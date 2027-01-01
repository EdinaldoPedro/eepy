"use client";

import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  UploadCloud,
} from "lucide-react";
import Paginacao, { paginar } from "../ui/paginacao";
import {
  classifyBatchDirections,
  countsInTotals,
  deduplicateNotes,
  documentKindLabels,
  guessCompany,
  listCompanies,
  parseXmlDocument,
  rowField,
  selectedDocumentTypeLabels,
  statusLabels,
  summarize,
  type DocumentKind,
  type NoteRow,
  type OperationDirection,
  type ProductRow,
  type SelectedDocumentType,
} from "./notas-xml";
import { gerarPlanilha } from "./planilha";

type OutputMode = "excel" | "pdf";
type ExcelModel = "produtos" | "notas";
type OutputOptions = {
  mode: OutputMode;
  excelModel: ExcelModel;
  includeAuthorized: boolean;
  includeCanceled: boolean;
  includeNoProtocol: boolean;
  includeInvalid: boolean;
  pdfIncludeNoteDetails: boolean;
  pdfIncludeTotals: boolean;
};

type InputFile = {
  name: string;
  relativePath: string;
  extension: string;
  text?: string;
  unsupported?: string;
};

const maxFolderDepth = 5;
const decoder = new TextDecoder("utf-8");

const initialOptions: OutputOptions = {
  mode: "excel",
  excelModel: "produtos",
  includeAuthorized: true,
  includeCanceled: true,
  includeNoProtocol: true,
  includeInvalid: true,
  pdfIncludeNoteDetails: false,
  pdfIncludeTotals: true,
};

function money(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function dateText(value: string) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("pt-BR");
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function htmlEscape(value: string | number) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;");
}

function formatCnpj(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 14) return value;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function formatCep(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length !== 8) return value;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

function formatPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return value;
}

function buildEmitterHtml(notes: NoteRow[]) {
  const emitters = Array.from(
    notes.reduce((map, note) => {
      const key = note.cnpj || note.emitente;
      if (!key || map.has(key)) return map;

      const address = [
        [rowField(note, "emit.enderEmit.xLgr"), rowField(note, "emit.enderEmit.nro")].filter(Boolean).join(", "),
        rowField(note, "emit.enderEmit.xBairro"),
        [rowField(note, "emit.enderEmit.xMun") || note.municipio, rowField(note, "emit.enderEmit.UF") || note.uf].filter(Boolean).join("/"),
        rowField(note, "emit.enderEmit.CEP") ? `CEP ${formatCep(rowField(note, "emit.enderEmit.CEP"))}` : "",
      ]
        .filter(Boolean)
        .join(" - ");

      map.set(key, {
        cnpj: note.cnpj,
        name: note.emitente,
        fantasy: note.fantasia,
        ie: rowField(note, "emit.IE"),
        address,
        phone: rowField(note, "emit.enderEmit.fone"),
      });
      return map;
    }, new Map<string, { cnpj: string; name: string; fantasy: string; ie: string; address: string; phone: string }>()),
  ).map(([, emitter]) => emitter);

  if (!emitters.length) return "";

  const visible = emitters.slice(0, 3);
  const restCount = emitters.length - visible.length;

  return `<div class="section emitter-section"><h2>Empresa emitente</h2><div class="emitter-grid">${visible
    .map(
      (emitter) =>
        `<div class="emitter-card"><div class="emitter-name">${htmlEscape(emitter.name || "Emitente não identificado")}</div>${emitter.fantasy ? `<div class="emitter-fantasy">${htmlEscape(emitter.fantasy)}</div>` : ""}<div class="emitter-data"><span>CNPJ ${htmlEscape(formatCnpj(emitter.cnpj || "-"))}</span>${emitter.ie ? `<span>IE ${htmlEscape(emitter.ie)}</span>` : ""}${emitter.phone ? `<span>Fone ${htmlEscape(formatPhone(emitter.phone))}</span>` : ""}</div>${emitter.address ? `<div class="emitter-address">${htmlEscape(emitter.address)}</div>` : ""}</div>`,
    )
    .join("")}</div>${restCount > 0 ? `<p class="pdf-note">Mais ${restCount} emitente(s) no lote.</p>` : ""}</div>`;
}

function filterNotes(notes: NoteRow[], options: OutputOptions) {
  return notes.filter((note) => {
    if (note.status === "autorizada") return options.includeAuthorized;
    if (note.status === "cancelada") return options.includeCanceled;
    if (note.status === "sem-protocolo") return options.includeNoProtocol;
    return options.includeInvalid;
  });
}
function buildProductRankHtml(products: ProductRow[]) {
  const grouped = Array.from(
    products.reduce((map, product) => {
      const key = product.descricao || product.codigo || "Produto sem descrição";
      const current = map.get(key) ?? { description: key, quantity: 0, total: 0 };
      current.quantity += product.quantidade;
      current.total += product.totalLiquido;
      map.set(key, current);
      return map;
    }, new Map<string, { description: string; quantity: number; total: number }>()),
  )
    .map(([, value]) => value)
    .sort((left, right) => right.total - left.total);

  if (!grouped.length) return "";

  const columnSize = 15;
  const maxVisibleProducts = 44;
  const visible = grouped.slice(0, maxVisibleProducts);
  const rest = grouped.slice(maxVisibleProducts);
  if (rest.length) {
    visible.push({
      description: `Demais produtos (${rest.length})`,
      quantity: rest.reduce((sum, product) => sum + product.quantity, 0),
      total: rest.reduce((sum, product) => sum + product.total, 0),
    });
  }

  const columnCount = visible.length <= columnSize ? 1 : visible.length <= columnSize * 2 ? 2 : 3;
  const columns = Array.from({ length: columnCount }, (_, index) => visible.slice(index * columnSize, (index + 1) * columnSize));
  const maxTotal = Math.max(...visible.map((product) => product.total), 1);
  let currentIndex = 0;

  const rowsHtml = columns
    .map(
      (column) =>
        `<div class="rank-column">${column
          .map((product) => {
            currentIndex += 1;
            const width = Math.max((product.total / maxTotal) * 100, 4);
            return `<div class="rank-row"><div class="rank-head"><span>${currentIndex}. ${htmlEscape(product.description)}</span><strong>${money(product.total)}</strong></div><div class="rank-meta">Qtd. ${product.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}</div><div class="rank-track"><div class="rank-bar" style="width:${width}%"></div></div></div>`;
          })
          .join("")}</div>`,
    )
    .join("");

  return `<div class="section"><h2>Ranking por produto</h2><div class="rank-list rank-cols-${columnCount}">${rowsHtml}</div></div>`;
}
function buildOperationBlockHtml(title: string, direction: OperationDirection, notes: NoteRow[], products: ProductRow[], options: OutputOptions) {
  const operationNotes = notes.filter((note) => note.operationDirection === direction);
  const operationProducts = products.filter((product) => product.operationDirection === direction);
  if (!operationNotes.length && !operationProducts.length) return "";

  const totals = summarize(operationNotes, 0);
  const tableHtml = options.pdfIncludeNoteDetails
    ? `<table><thead><tr><th>Nota</th><th>Data</th><th>Status</th><th>Emitente</th><th>Destinatário/Tomador</th><th>Itens</th><th>Valor</th></tr></thead><tbody>${operationNotes
        .map(
          (note) =>
            `<tr><td>${htmlEscape(note.numero || "-")}</td><td>${htmlEscape(dateText(note.emissao) || "-")}</td><td>${htmlEscape(statusLabels[note.status])}</td><td>${htmlEscape(note.emitente || "-")}</td><td>${htmlEscape(note.counterpartyName || "-")}</td><td>${note.itens}</td><td>${money(note.valorNota)}</td></tr>`,
        )
        .join("")}</tbody></table>`
    : "";

  return `<div class="section operation-section"><h2>${htmlEscape(title)}</h2><div class="total"><div><div class="label">Notas</div><div class="value">${operationNotes.length}</div></div><div><div class="label">Valor das notas</div><div class="value">${money(totals.valorNotas)}</div></div><div><div class="label">Produtos/serviços</div><div class="value">${money(totals.valorProdutos)}</div></div><div><div class="label">Itens/serviços</div><div class="value">${totals.itens}</div></div></div>${buildProductRankHtml(operationProducts)}${tableHtml}</div>`;
}

function buildOperationsOverviewHtml(notes: NoteRow[]) {
  const saidas = summarize(notes.filter((note) => note.operationDirection === "saida"), 0);
  const entradas = summarize(notes.filter((note) => note.operationDirection === "entrada"), 0);
  return `<div class="section"><h2>Resumo das operações</h2><table><thead><tr><th>Operação</th><th>Notas</th><th>Autorizadas</th><th>Canceladas</th><th>Sem protocolo</th><th>Valor</th></tr></thead><tbody><tr><td>Saídas</td><td>${saidas.autorizada + saidas.cancelada + saidas["sem-protocolo"] + saidas.invalida}</td><td>${saidas.autorizada}</td><td>${saidas.cancelada}</td><td>${saidas["sem-protocolo"]}</td><td>${money(saidas.valorNotas)}</td></tr><tr><td>Entradas</td><td>${entradas.autorizada + entradas.cancelada + entradas["sem-protocolo"] + entradas.invalida}</td><td>${entradas.autorizada}</td><td>${entradas.cancelada}</td><td>${entradas["sem-protocolo"]}</td><td>${money(entradas.valorNotas)}</td></tr></tbody></table></div>`;
}
function buildReportHtml(notes: NoteRow[], products: ProductRow[], invalidFiles: string[], options: OutputOptions, selectedType: SelectedDocumentType = "nfce") {
  const totals = summarize(notes, options.includeInvalid ? invalidFiles.length : 0);
  const adjustmentValue = totals.valorNotas - totals.valorProdutos + totals.descontos;
  const cards = [
    ["Autorizadas", totals.autorizada],
    ["Canceladas", totals.cancelada],
    ["Sem protocolo", totals["sem-protocolo"]],
    ["Inválidas", totals.invalida],
  ];
  const isOperationReport = selectedType !== "nfce";
  const operationSections = isOperationReport
    ? buildOperationBlockHtml("Saídas", "saida", notes, products, options) + buildOperationBlockHtml("Entradas", "entrada", notes, products, options) + buildOperationsOverviewHtml(notes)
    : "";

  return `<!doctype html><html><head><meta charset="utf-8"><title>Relatório de notas eepy</title><style>
    @page { margin: 18mm; }
    body { margin: 0; background: #f8fafc; color: #0f172a; font-family: Arial, sans-serif; }
    .hero { border-radius: 24px; padding: 28px; color: white; background: linear-gradient(135deg, #06111f, #12364b 58%, #f97316); }
    .eyebrow { color: #a5f3fc; font-size: 11px; font-weight: 700; letter-spacing: .22em; text-transform: uppercase; }
    h1 { margin: 12px 0 8px; font-size: 30px; line-height: 1.1; }
    .muted { color: #cbd5e1; font-size: 13px; line-height: 1.55; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-top: 18px; }
    .card { border: 1px solid #dbeafe; border-radius: 16px; background: white; padding: 15px; }
    .label { color: #64748b; font-size: 10px; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; }
    .value { margin-top: 8px; font-size: 24px; font-weight: 800; color: #0f172a; }
    .section { margin-top: 22px; border: 1px solid #e2e8f0; border-radius: 18px; background: white; padding: 18px; }
    h2 { margin: 0 0 12px; font-size: 18px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th { text-align: left; color: #475569; background: #f1f5f9; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px; vertical-align: top; }
    .total { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
    .emitter-section { margin-top: 18px; }
    .emitter-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .emitter-card { min-width: 0; border-radius: 14px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 14px; }
    .emitter-name { font-size: 14px; font-weight: 800; color: #0f172a; }
    .emitter-fantasy { margin-top: 3px; color: #0f766e; font-size: 12px; font-weight: 700; }
    .emitter-data { display: grid; gap: 3px; margin-top: 10px; color: #334155; font-size: 11px; font-weight: 700; }
    .emitter-address { margin-top: 10px; color: #64748b; font-size: 11px; line-height: 1.45; }
    .pdf-note { margin: 10px 0 0; color: #64748b; font-size: 11px; }
    .rank-list { display: grid; gap: 12px; }
    .rank-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rank-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .rank-column { display: grid; gap: 8px; min-width: 0; }
    .rank-row { break-inside: avoid; min-width: 0; }
    .rank-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 10px; font-weight: 700; }
    .rank-head span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .rank-head strong { white-space: nowrap; }
    .rank-meta { margin-top: 2px; color: #64748b; font-size: 9px; }
    .rank-track { height: 6px; margin-top: 4px; overflow: hidden; border-radius: 999px; background: #e2e8f0; }
    .rank-bar { height: 100%; border-radius: inherit; background: linear-gradient(90deg, #67e8f9, #f97316); }
    .footer { margin-top: 18px; color: #64748b; font-size: 11px; text-align: right; }
    @media print {
      @page { size: A4 portrait; margin: 7mm; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display:none; }
      body { background: white; font-size: 10px; }
      .hero { border-radius: 14px; padding: 12px 16px; }
      .eyebrow { font-size: 8px; letter-spacing: .16em; }
      h1 { margin: 4px 0 2px; font-size: 20px; }
      .muted { font-size: 9px; line-height: 1.3; }
      .cards { grid-template-columns: repeat(4, 1fr); gap: 5px; margin-top: 6px; }
      .card { border-radius: 10px; padding: 8px; }
      .label { font-size: 7px; letter-spacing: .12em; }
      .value { margin-top: 3px; font-size: 13px; }
      .section { break-inside: avoid; margin-top: 8px; border-radius: 12px; padding: 10px; }
      h2 { margin-bottom: 6px; font-size: 13px; }
      .total { grid-template-columns: repeat(2, 1fr); gap: 6px; }
      .section .muted { margin: 6px 0 0 !important; font-size: 8px; line-height: 1.25; }
      .emitter-section { margin-top: 8px; }
      .emitter-grid { grid-template-columns: 1fr; gap: 6px; }
      .emitter-card { border-radius: 10px; padding: 8px; }
      .emitter-name { font-size: 11px; }
      .emitter-fantasy { margin-top: 1px; font-size: 9px; }
      .emitter-data { gap: 1px; margin-top: 5px; font-size: 8px; }
      .emitter-address { margin-top: 5px; font-size: 8px; line-height: 1.25; }
      .rank-list { gap: 6px; }
      .rank-column { gap: 4px; }
      .rank-head { gap: 5px; font-size: 7.5px; }
      .rank-meta { margin-top: 0; font-size: 7px; }
      .rank-track { height: 3px; margin-top: 2px; }
      table { font-size: 7.5px; }
      th, td { padding: 3px 5px; }
      .notes-section { break-before: page; page-break-before: always; }
      .notes-section table { font-size: 8px; }
      .notes-section th, .notes-section td { padding: 4px 6px; }
      .footer { display: none; }
    }
  </style></head><body>
    <button class="no-print" onclick="window.print()" style="position:fixed;right:18px;top:18px;border:0;border-radius:999px;background:#0f172a;color:white;padding:10px 16px;font-weight:700;">Salvar em PDF</button>
    <div class="hero"><div class="eyebrow">Linha Ágil / eepy</div><h1>Relatório resumido de notas</h1><div class="muted">Gerado em ${htmlEscape(new Date().toLocaleString("pt-BR"))}. Configurado com ${notes.length} notas consideradas no resumo.</div></div>
    ${buildEmitterHtml(notes)}
    ${options.pdfIncludeTotals ? `<div class="cards">${cards.map(([label, value]) => `<div class="card"><div class="label">${label}</div><div class="value">${value}</div></div>`).join("")}</div><div class="section"><h2>Totalizadores financeiros</h2><div class="total"><div><div class="label">Valor das notas</div><div class="value">${money(totals.valorNotas)}</div></div><div><div class="label">Valor dos produtos</div><div class="value">${money(totals.valorProdutos)}</div></div><div><div class="label">Descontos</div><div class="value">${money(totals.descontos)}</div></div><div><div class="label">Outros / ajustes</div><div class="value">${money(adjustmentValue)}</div></div></div><p class="muted" style="color:#64748b;margin:14px 0 0">A diferença aparece porque o valor da nota pode incluir outros valores, frete, seguro, tributos ou ajustes além do total bruto de produtos e descontos.</p></div>` : ""}
    ${isOperationReport ? "" : buildProductRankHtml(products)}
    ${operationSections}
    ${!isOperationReport && options.pdfIncludeNoteDetails ? `<div class="section notes-section"><h2>Notas consideradas</h2><table><thead><tr><th>Tipo</th><th>Nota</th><th>Data</th><th>Status</th><th>Emitente</th><th>Itens</th><th>Valor</th></tr></thead><tbody>${notes.map((note) => `<tr><td>${htmlEscape(documentKindLabels[note.documentKind])}</td><td>${htmlEscape(note.numero || "-")}</td><td>${htmlEscape(dateText(note.emissao) || "-")}</td><td>${htmlEscape(statusLabels[note.status])}</td><td>${htmlEscape(note.emitente || "-")}</td><td>${note.itens}</td><td>${money(note.valorNota)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${options.includeInvalid && invalidFiles.length ? `<div class="section"><h2>Arquivos inválidos</h2><table><tbody>${invalidFiles.map((file) => `<tr><td>${htmlEscape(file)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div class="footer">eepy - Conversor de notas para Excel e PDF</div>
  </body></html>`;
}

function openPrintableReport(notes: NoteRow[], products: ProductRow[], invalidFiles: string[], options: OutputOptions, selectedType: SelectedDocumentType) {
  const report = window.open("", "_blank", "width=1100,height=800");
  if (!report) return;
  report.document.write(buildReportHtml(notes, products, invalidFiles, options, selectedType));
  report.document.close();
  report.focus();
}
async function inflateRaw(data: Uint8Array) {
  if (!("DecompressionStream" in window)) {
    throw new Error("Seu navegador não suporta descompactação ZIP automática.");
  }

  const payload = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function u16(data: DataView, offset: number) {
  return data.getUint16(offset, true);
}

function u32(data: DataView, offset: number) {
  return data.getUint32(offset, true);
}

async function extractRar(file: File): Promise<InputFile[]> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/nfce/extract-rar", {
    method: "POST",
    body: formData,
  });
  const payload = (await response.json()) as { files?: Array<{ name: string; relativePath: string; text: string }>; error?: string };

  if (!response.ok) {
    throw new Error(payload.error || "Não foi possível extrair o arquivo RAR.");
  }

  return (payload.files ?? []).map((item) => ({
    name: item.name,
    relativePath: `${file.name}/${item.relativePath}`,
    extension: "xml",
    text: item.text,
  }));
}
async function extractZip(file: File): Promise<InputFile[]> {
  const buffer = await file.arrayBuffer();
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;

  for (let index = bytes.length - 22; index >= 0; index -= 1) {
    if (u32(view, index) === 0x06054b50) {
      eocd = index;
      break;
    }
  }

  if (eocd === -1) {
    return [{ name: file.name, relativePath: file.name, extension: "zip", unsupported: "ZIP inválido" }];
  }

  const entries = u16(view, eocd + 10);
  let centralOffset = u32(view, eocd + 16);
  const files: InputFile[] = [];

  for (let entry = 0; entry < entries; entry += 1) {
    if (u32(view, centralOffset) !== 0x02014b50) break;

    const method = u16(view, centralOffset + 10);
    const compressedSize = u32(view, centralOffset + 20);
    const nameLength = u16(view, centralOffset + 28);
    const extraLength = u16(view, centralOffset + 30);
    const commentLength = u16(view, centralOffset + 32);
    const localOffset = u32(view, centralOffset + 42);
    const name = decoder.decode(bytes.slice(centralOffset + 46, centralOffset + 46 + nameLength));
    const extension = name.split(".").pop()?.toLowerCase() ?? "";

    if (extension === "xml") {
      const localNameLength = u16(view, localOffset + 26);
      const localExtraLength = u16(view, localOffset + 28);
      const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = bytes.slice(dataOffset, dataOffset + compressedSize);
      let extracted: Uint8Array | null = null;

      if (method === 0) {
        extracted = compressed;
      } else if (method === 8) {
        extracted = await inflateRaw(compressed);
      }

      if (extracted) {
        files.push({
          name: name.split("/").pop() ?? name,
          relativePath: `${file.name}/${name}`,
          extension: "xml",
          text: decoder.decode(extracted),
        });
      } else {
        files.push({ name, relativePath: `${file.name}/${name}`, extension, unsupported: "Método ZIP não suportado" });
      }
    }

    if (extension === "zip" || extension === "rar") {
      files.push({ name, relativePath: `${file.name}/${name}`, extension: "rar", unsupported: "está compactado dentro do ZIP; extraia e envie separado" });
    }

    centralOffset += 46 + nameLength + extraLength + commentLength;
  }

  return files;
}

function folderDepth(relativePath: string) {
  return Math.max(relativePath.split(/[\\/]/).length - 1, 0);
}

async function normalizeFiles(fileList: FileList) {
  const inputFiles: InputFile[] = [];
  const warnings: string[] = [];

  for (const file of Array.from(fileList)) {
    const relativePath = file.webkitRelativePath || file.name;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";

    if (folderDepth(relativePath) > maxFolderDepth) {
      warnings.push(`${relativePath} ignorado: acima de ${maxFolderDepth} subpastas.`);
      continue;
    }

    if (extension === "xml") {
      inputFiles.push({ name: file.name, relativePath, extension, text: await file.text() });
    } else if (extension === "zip") {
      inputFiles.push(...(await extractZip(file)));
    } else if (extension === "rar") {
      try {
        const extracted = await extractRar(file);
        if (extracted.length) {
          inputFiles.push(...extracted);
        } else {
          warnings.push(`${relativePath}: RAR extraído, mas nenhum XML foi encontrado até ${maxFolderDepth} subpastas.`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha ao extrair RAR.";
        warnings.push(`${relativePath}: ${message}`);
      }
    } else {
      inputFiles.push({ name: file.name, relativePath, extension, unsupported: "Formato ignorado" });
    }
  }

  return { inputFiles, warnings };
}

function waitForPaint() {
  // requestAnimationFrame para quando a aba fica em segundo plano e travava a importacao.
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

export default function NotasConverter() {
  const [selectedDocumentType, setSelectedDocumentType] = useState<SelectedDocumentType>("nfce");
  const [options, setOptions] = useState(initialOptions);
  const [readNotes, setReadNotes] = useState<NoteRow[]>([]);
  const [readProducts, setReadProducts] = useState<ProductRow[]>([]);
  const [companyId, setCompanyId] = useState("");
  const [invalidFiles, setInvalidFiles] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingMessage, setProcessingMessage] = useState("Preparando leitura dos arquivos...");
  const [page, setPage] = useState(1);
  const [hasRead, setHasRead] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const companies = useMemo(() => (selectedDocumentType === "nfce" ? [] : listCompanies(readNotes)), [readNotes, selectedDocumentType]);
  const { notes, products } = useMemo(() => classifyBatchDirections(readNotes, readProducts, selectedDocumentType, companyId), [readNotes, readProducts, selectedDocumentType, companyId]);
  const filteredNotes = useMemo(() => filterNotes(notes, options), [notes, options]);
  const filteredKeys = useMemo(() => new Set(filteredNotes.map((note) => note.chave)), [filteredNotes]);
  const filteredProducts = useMemo(() => products.filter((product) => filteredKeys.has(product.chave)), [products, filteredKeys]);
  const totals = useMemo(() => summarize(filteredNotes, options.includeInvalid ? invalidFiles.length : 0), [filteredNotes, invalidFiles.length, options.includeInvalid]);
  const documentBreakdown = useMemo(() => {
    return filteredNotes.reduce<Partial<Record<DocumentKind, number>>>((acc, note) => {
      acc[note.documentKind] = (acc[note.documentKind] ?? 0) + 1;
      return acc;
    }, {});
  }, [filteredNotes]);
  const detectedDocuments = (Object.entries(documentBreakdown) as Array<[DocumentKind, number]>).filter(([, count]) => count > 0);

  async function processFiles(files: FileList | null) {
    if (!files?.length) return;
    setIsProcessing(true);
    setProcessingMessage("Recebendo arquivos e preparando leitura...");
    try {
      await waitForPaint();
      setProcessingMessage(`Extraindo pacotes e localizando XMLs de ${selectedDocumentTypeLabels[selectedDocumentType]}...`);
      await waitForPaint();
      const normalized = await normalizeFiles(files);
      setProcessingMessage(`Lendo ${normalized.inputFiles.length} arquivo(s) XML...`);
      await waitForPaint();
      const parsed = normalized.inputFiles.reduce(
        (acc, inputFile) => {
          if (!inputFile.text) {
            acc.warnings.push(inputFile.unsupported ? `${inputFile.relativePath}: ${inputFile.unsupported}` : `${inputFile.relativePath}: sem conteúdo`);
            if (inputFile.extension !== "rar") acc.invalidFiles.push(inputFile.relativePath);
            return acc;
          }
          const result = parseXmlDocument(inputFile.text, inputFile.relativePath, selectedDocumentType);
          acc.notes.push(...result.notes);
          acc.products.push(...result.products);
          acc.invalidFiles.push(...result.invalidFiles);
          acc.warnings.push(...result.warnings);
          return acc;
        },
        { notes: [] as NoteRow[], products: [] as ProductRow[], invalidFiles: [] as string[], warnings: [...normalized.warnings] as string[] },
      );
      setProcessingMessage("Organizando notas, produtos e totalizadores...");
      await waitForPaint();
      const unique = deduplicateNotes(parsed.notes, parsed.products);
      setReadNotes(unique.notes);
      setReadProducts(unique.products);
      setCompanyId(guessCompany(unique.notes));
      setInvalidFiles(parsed.invalidFiles);
      setWarnings(normalized.inputFiles.length ? parsed.warnings : [...parsed.warnings, "Nenhum XML encontrado nos arquivos enviados."]);
      setPage(1);
      setHasRead(true);
    } catch (error) {
      setWarnings([`Não foi possível ler os arquivos: ${error instanceof Error ? error.message : "erro desconhecido"}`]);
      setHasRead(true);
    } finally {
      setIsProcessing(false);
    }
  }

  function changeDocumentType(type: SelectedDocumentType) {
    setSelectedDocumentType(type);
    setReadNotes([]);
    setReadProducts([]);
    setCompanyId("");
    setInvalidFiles([]);
    setWarnings([]);
    setHasRead(false);
  }

  function setOption<K extends keyof OutputOptions>(key: K, value: OutputOptions[K]) {
    setOptions((current) => ({ ...current, [key]: value }));
  }

  // Arquivo que ja tem um aviso proprio nao precisa do aviso generico.
  const alerts = [...warnings, ...invalidFiles.filter((file) => !warnings.some((warning) => warning.startsWith(file))).map((file) => `${file}: XML inválido ou não reconhecido`)];

  async function generateOutputs() {
    if (options.mode === "pdf") {
      openPrintableReport(filteredNotes, filteredProducts.filter((product) => countsInTotals(product.status)), invalidFiles, options, selectedDocumentType);
      return;
    }
    setIsProcessing(true);
    setProcessingMessage("Montando a planilha...");
    try {
      await waitForPaint();
      const planilha = await gerarPlanilha({ tipo: selectedDocumentType, modelo: options.excelModel, notas: filteredNotes, produtos: filteredProducts, avisos: options.includeInvalid ? alerts : warnings });
      const meses = filteredNotes.map((note) => note.emissao.slice(0, 7)).filter(Boolean).sort();
      const periodo = meses.length ? `-${meses[0]}${meses[0] === meses[meses.length - 1] ? "" : `-a-${meses[meses.length - 1]}`}` : "";
      downloadBlob(`${selectedDocumentType}${periodo}.xlsx`, planilha);
    } catch (error) {
      setWarnings((current) => [`Não foi possível gerar a planilha: ${error instanceof Error ? error.message : "erro desconhecido"}`, ...current]);
    } finally {
      setIsProcessing(false);
    }
  }

  const notesPage = paginar(filteredNotes, page);
  const canGenerate = filteredNotes.length > 0 || (options.includeInvalid && invalidFiles.length > 0);
  // Com notas lidas, os avisos vem depois dos totais; sem nenhuma, eles sao o que importa.
  const alertsCard = alerts.length ? (
    <section role="alert" className="surface-card rounded-[28px] border border-orange-300/25 p-6 md:p-7">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-orange-100"><AlertTriangle className="h-4 w-4" aria-hidden="true" />Avisos da leitura ({alerts.length})</h2>
      <ul className="mt-4 max-h-60 space-y-3 overflow-y-auto pr-1 text-sm">
        {alerts.map((item, index) => {
          const [, file = "", reason = item] = /^(.*\.\w{2,4}): ([\s\S]*)$/.exec(item) ?? [];
          return (
            <li key={`${item}-${index}`}>
              <p className="leading-6 text-slate-200">{reason.charAt(0).toUpperCase() + reason.slice(1)}</p>
              {file ? <p title={file} className="break-all text-xs leading-5 text-slate-400">{file.split("/").pop()}</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  ) : null;
  const outputLabel = options.mode === "excel" ? "Gerar Excel" : "Abrir relatório PDF";

  return (
    <div className="relative grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
      {isProcessing ? (
        <div role="status" className="fixed inset-x-4 top-6 z-50 mx-auto max-w-xl rounded-[28px] border border-cyan-200/25 bg-slate-950/95 p-5 shadow-[0_24px_80px_rgba(8,47,73,0.55)] backdrop-blur-xl">
          <div className="flex items-start gap-4">
            <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-cyan-300/10">
              <span className="absolute h-12 w-12 animate-ping rounded-2xl border border-cyan-200/25" />
              <Loader2 className="h-6 w-6 animate-spin text-cyan-100" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">Processando {selectedDocumentTypeLabels[selectedDocumentType]}</p>
              <p className="mt-1 text-sm leading-6 text-slate-300">{processingMessage}</p>
              <div className="mt-4 space-y-2">
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full w-1/2 animate-[pulse_1.15s_ease-in-out_infinite] rounded-full bg-[linear-gradient(90deg,#67e8f9,#f97316)] shadow-[0_0_24px_rgba(103,232,249,0.45)]" />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <span className="h-1.5 animate-pulse rounded-full bg-cyan-200/45" />
                  <span className="h-1.5 animate-pulse rounded-full bg-orange-200/35 [animation-delay:120ms]" />
                  <span className="h-1.5 animate-pulse rounded-full bg-white/25 [animation-delay:240ms]" />
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
      <div className="space-y-5">
        <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
          <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">1. Entrada</p>
          <h2 className="mt-4 text-2xl font-semibold text-white">Adicione as notas</h2>
          <p className="mt-3 text-sm leading-7 text-slate-300">Escolha o tipo antes de importar. Notas de outro tipo ficam de fora. Trocar o tipo limpa a lista.</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {(["nfce", "nfe", "nfse"] as SelectedDocumentType[]).map((type) => (
              <button key={type} type="button" aria-pressed={selectedDocumentType === type} disabled={isProcessing} onClick={() => changeDocumentType(type)} className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${selectedDocumentType === type ? "border-cyan-300/50 bg-cyan-300/12 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/8"}`}>{selectedDocumentTypeLabels[type]}</button>
            ))}
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <button type="button" disabled={isProcessing} onClick={() => fileInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-cyan-300/20 bg-cyan-300/10 px-4 py-4 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-300/15 disabled:cursor-not-allowed disabled:opacity-50"><UploadCloud className="h-5 w-5" />XML, ZIP ou RAR</button>
            <button type="button" disabled={isProcessing} onClick={() => folderInputRef.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-orange-300/20 bg-orange-300/10 px-4 py-4 text-sm font-semibold text-orange-50 transition hover:bg-orange-300/15 disabled:cursor-not-allowed disabled:opacity-50"><FolderOpen className="h-5 w-5" />Pasta</button>
          </div>
          <input ref={fileInputRef} type="file" multiple accept=".xml,.zip,.rar,application/xml,text/xml,application/zip,application/x-rar-compressed" className="hidden" onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => processFiles(event.target.files)} />
          <input ref={folderInputRef} type="file" multiple className="hidden" // @ts-expect-error webkitdirectory is a browser-specific folder picker attribute.
            webkitdirectory="true" onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => processFiles(event.target.files)} />
          <p className="mt-4 text-xs leading-5 text-slate-400">Pastas com até {maxFolderDepth} níveis. XML e ZIP são lidos no seu navegador; RAR é enviado ao servidor para ser aberto e apagado em seguida.</p>
        </section>

        <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
          <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">2. Saída</p>
          <h2 className="mt-4 text-2xl font-semibold text-white">Como você quer o resultado?</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {(["excel", "pdf"] as OutputMode[]).map((mode) => (
              <button key={mode} type="button" aria-pressed={options.mode === mode} onClick={() => setOption("mode", mode)} className={`flex flex-col justify-start rounded-2xl border px-4 py-4 text-left transition ${options.mode === mode ? "border-cyan-300/50 bg-cyan-300/12 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/8"}`}>
                <span className="flex items-center gap-2 text-sm font-semibold">{mode === "excel" ? <FileSpreadsheet className="h-4 w-4" /> : <FileText className="h-4 w-4" />}{mode === "excel" ? "Excel" : "PDF"}</span>
                <span className="mt-2 block text-xs leading-5 text-slate-400">{mode === "excel" ? "Resumo, notas, impostos e dados completos, em abas." : "Relatório resumido, com totais."}</span>
              </button>
            ))}
          </div>

          {selectedDocumentType !== "nfse" ? (
            <>
          <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/45 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">{options.mode === "excel" ? "Detalhamento" : "Conteúdo do relatório"}</p>
            {options.mode === "excel" ? (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  {(["produtos", "notas"] as ExcelModel[]).map((model) => (
                    <button key={model} type="button" aria-pressed={options.excelModel === model} onClick={() => setOption("excelModel", model)} className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition ${options.excelModel === model ? "border-orange-300/45 bg-orange-300/12 text-white" : "border-white/10 bg-white/5 text-slate-300"}`}>{model === "produtos" ? "Por produto" : "Por nota"}</button>
                  ))}
                </div>
                <p className="text-xs leading-5 text-slate-400">{options.excelModel === "produtos" ? "Inclui a lista de itens e o ranking de produtos, além do resumo, das notas e dos impostos." : "Mais enxuta: resumo, uma linha por nota e impostos por CFOP."}</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <label className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200"><span>Mostrar totais</span><input type="checkbox" checked={options.pdfIncludeTotals} onChange={(event) => setOption("pdfIncludeTotals", event.target.checked)} className="h-4 w-4 accent-cyan-300" /></label>
                <label className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200"><span>Listar notas no relatório</span><input type="checkbox" checked={options.pdfIncludeNoteDetails} onChange={(event) => setOption("pdfIncludeNoteDetails", event.target.checked)} className="h-4 w-4 accent-cyan-300" /></label>
              </div>
            )}
          </div>

          <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/45 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">Notas incluídas</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[["includeAuthorized", "Autorizadas"], ["includeCanceled", "Canceladas"], ["includeNoProtocol", "Sem protocolo"], ["includeInvalid", "Inválidas"]].map(([key, label]) => (
                <label key={key} className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200"><span>{label}</span><input type="checkbox" checked={options[key as keyof OutputOptions] as boolean} onChange={(event) => setOption(key as keyof OutputOptions, event.target.checked as never)} className="h-4 w-4 accent-cyan-300" /></label>
              ))}
            </div>
          </div>

            </>
          ) : null}

          <button type="button" disabled={!canGenerate || isProcessing} onClick={generateOutputs} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#67e8f9,#f97316)] px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_18px_44px_rgba(14,165,233,0.22)] transition-all duration-300 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45">{isProcessing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{outputLabel}</button>
        </section>
      </div>

      <div className="min-w-0 space-y-5">
        {!hasRead ? (
          <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
            <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">Conferência</p>
            <h2 className="mt-4 text-2xl font-semibold text-white">Nenhuma nota ainda</h2>
            <p className="mt-3 text-sm leading-7 text-slate-300">Depois de adicionar os arquivos, os totais e a lista de notas aparecem aqui para você conferir antes de gerar o resultado.</p>
          </section>
        ) : (
          <>
            {filteredNotes.length ? null : alertsCard}

            <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">Conferência</p>
                  <h2 className="mt-4 text-2xl font-semibold text-white">{filteredNotes.length} {filteredNotes.length === 1 ? "nota incluída" : "notas incluídas"}</h2>
                </div>
                {canGenerate ? <span className="inline-flex w-fit items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1 text-xs text-cyan-100"><CheckCircle2 className="h-4 w-4" />Pronto para gerar</span> : null}
              </div>

              <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[["Autorizadas", totals.autorizada, "text-cyan-100"], ["Canceladas", totals.cancelada, "text-orange-100"], ["Sem protocolo", totals["sem-protocolo"], "text-slate-100"], ["Inválidas", totals.invalida, "text-rose-100"]].map(([label, value, tone]) => (
                  <div key={label} className="rounded-2xl border border-white/10 bg-slate-950/45 p-4"><dt className="text-xs text-slate-400">{label}</dt><dd className={`mt-2 text-2xl font-semibold ${tone}`}>{value}</dd></div>
                ))}
              </dl>
              <dl className="mt-3 divide-y divide-white/10 rounded-2xl border border-white/10 bg-slate-950/45 px-4 text-sm">
                {[["Produtos ou serviços", money(totals.valorProdutos)], ["Descontos", money(totals.descontos)], ["Quantidade de itens", totals.itens], ["Total das notas", money(totals.valorNotas)]].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-3 last:text-base last:font-semibold"><dt className="text-slate-300">{label}</dt><dd className="text-right text-white">{value}</dd></div>
                ))}
              </dl>
              {companies.length > 1 ? (
                <label className="mt-4 block text-sm text-slate-300">
                  <span className="mb-2 block">Sua empresa</span>
                  <select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="w-full rounded-2xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-white outline-none transition focus:border-cyan-300/50">
                    <option value="">Escolha a empresa</option>
                    {companies.map((company) => <option key={company.id} value={company.id}>{company.name || company.id} ({company.count} {company.count === 1 ? "nota" : "notas"})</option>)}
                  </select>
                  <span className="mt-2 block text-xs leading-5 text-slate-400">{companyId ? "Define o que é entrada e o que é saída. Troque se não for a empresa certa." : "Escolha para separar o que é entrada e o que é saída."}</span>
                </label>
              ) : null}
              {detectedDocuments.length ? <p className="mt-4 text-sm leading-6 text-slate-400">Tipos encontrados: {detectedDocuments.map(([kind, count]) => `${documentKindLabels[kind]} (${count})`).join(", ")}</p> : null}
            </section>

            {filteredNotes.length ? alertsCard : null}

            {filteredNotes.length ? (
              <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
                <h2 className="text-lg font-semibold text-white">Notas lidas</h2>
                <ul className="mt-4 divide-y divide-white/10">
                  {notesPage.items.map((note, index) => (
                    <li key={`${note.chave}-${notesPage.start + index}`} className="flex items-start justify-between gap-4 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold text-white">Nº {note.numero || "não informado"} <span className="ml-1 font-normal text-slate-400">{statusLabels[note.status]}</span></p>
                        <p className="truncate text-slate-400" title={note.emitente}>{note.emitente || "Emitente não identificado"}</p>
                      </div>
                      <p className="shrink-0 font-semibold text-slate-100">{money(note.valorNota)}</p>
                    </li>
                  ))}
                </ul>
                <Paginacao total={filteredNotes.length} page={notesPage.current} onChange={setPage} />
              </section>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
