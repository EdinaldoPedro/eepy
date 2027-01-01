// Desenho do DANFE em A4 retrato. Medidas em milimetros a partir do canto superior esquerdo.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import { code128 } from "./code128";
import { child, children, dateBr, text, timeBr, type Nfe } from "./nfe-xml";
import { cep, joined, mm, money, number, printable, taxId, textWidth, wrap, type Align, type Fonts } from "./pdf-comum";

const pageWidth = 210;
const pageHeight = 297;
const left = 5;
const top = 5;
const width = 200;
const bottom = 292;
const rowHeight = 6.5;
const titleHeight = 3.5;
const tableHeadHeight = 4;
const itemSize = 6;
const itemLine = 2.5;
const infoSize = 6.5;
const infoLine = 2.6;
const infoWidth = 130;
const infoBoxHeight = 30;
const issqnHeight = titleHeight + rowHeight;
const firstPageBottom = bottom - infoBoxHeight - titleHeight - issqnHeight;
const black = rgb(0, 0, 0);

type TextOptions = { size?: number; bold?: boolean; align?: Align; min?: number };
type Column = { label: string; width: number; align: Align };
type ItemChunk = { cells: string[][]; lines: number };
type PagePlan = { items: ItemChunk[]; info: string[] };

const freightLabels: Record<string, string> = {
  "0": "0 - Emitente (CIF)",
  "1": "1 - Destinatário (FOB)",
  "2": "2 - Terceiros",
  "3": "3 - Próprio/Remet.",
  "4": "4 - Próprio/Dest.",
  "9": "9 - Sem frete",
};

const phone = (value: string) => value.replace(/^0?(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
const invoiceNumber = (value: string) => value.padStart(9, "0").replace(/(\d{3})(\d{3})(\d{3})/, "$1.$2.$3");
class Canvas {
  constructor(
    private page: PDFPage,
    private fonts: Fonts,
  ) {}

  box(x: number, y: number, w: number, h: number) {
    this.page.drawRectangle({ x: x * mm, y: (pageHeight - y - h) * mm, width: w * mm, height: h * mm, borderColor: black, borderWidth: 0.6 });
  }

  line(x1: number, y1: number, x2: number, y2: number, dashed = false) {
    this.page.drawLine({
      start: { x: x1 * mm, y: (pageHeight - y1) * mm },
      end: { x: x2 * mm, y: (pageHeight - y2) * mm },
      thickness: 0.5,
      color: black,
      dashArray: dashed ? [2, 2] : undefined,
    });
  }

  /** Escreve uma linha com a base em y. Reduz a fonte ate caber e, no limite, corta com reticencias. */
  text(value: string, x: number, y: number, w: number, { size = 8, bold = false, align = "left", min = 5 }: TextOptions = {}) {
    const font = bold ? this.fonts.bold : this.fonts.regular;
    let content = printable(value, this.fonts);
    if (!content) return;
    const available = w * mm;
    let fit = Math.max(min, Math.min(size, (size * available) / textWidth(font, content, size)));
    if (fit > size) fit = size;
    if (textWidth(font, content, fit) > available + 0.01) {
      while (content.length > 1 && textWidth(font, `${content}...`, fit) > available) content = content.slice(0, -1);
      content = `${content.trimEnd()}...`;
    }
    const free = available - textWidth(font, content, fit);
    const shift = align === "right" ? free : align === "center" ? free / 2 : 0;
    this.page.drawText(content, { x: x * mm + shift, y: (pageHeight - y) * mm, size: fit, font, color: black });
  }

  field(x: number, y: number, w: number, label: string, value: string, options: TextOptions = {}, h = rowHeight) {
    this.box(x, y, w, h);
    this.text(label, x + 0.8, y + 2, w - 1.6, { size: 5, min: 3.5 });
    this.text(value, x + 0.8, y + h - 1.2, w - 1.6, options);
  }

  fields(y: number, columns: Array<[number, string, string, TextOptions?]>) {
    let x = left;
    for (const [w, label, value, options] of columns) {
      this.field(x, y, w, label, value, options);
      x += w;
    }
    return y + rowHeight;
  }

  title(y: number, label: string) {
    this.text(label, left + 0.8, y + titleHeight - 0.9, width, { size: 6.5, bold: true });
    return y + titleHeight;
  }

  barcode(value: string, x: number, y: number, w: number, h: number) {
    const bars = code128(value);
    const unit = w / bars.reduce((sum, bar) => sum + bar, 0);
    let position = x;
    bars.forEach((bar, index) => {
      if (index % 2 === 0) {
        this.page.drawRectangle({ x: position * mm, y: (pageHeight - y - h) * mm, width: bar * unit * mm, height: h * mm, color: black });
      }
      position += bar * unit;
    });
  }

  watermark(value: string) {
    const font = this.fonts.bold;
    const size = Math.min(70, (230 * mm) / textWidth(font, value, 1));
    const length = textWidth(font, value, size);
    const half = Math.SQRT1_2 * (length / 2);
    this.page.drawText(value, {
      x: (pageWidth * mm) / 2 - half + size * 0.25,
      y: (pageHeight * mm) / 2 - half - size * 0.25,
      size,
      font,
      rotate: degrees(45),
      color: rgb(0.75, 0.1, 0.1),
      opacity: 0.2,
    });
  }
}

function itemColumns(nfe: Nfe): Column[] {
  const simples = ["1", "4"].includes(text(nfe.infNFe, "emit/CRT"));
  return [
    { label: "CÓDIGO", width: 16, align: "left" },
    { label: "DESCRIÇÃO DOS PRODUTOS / SERVIÇOS", width: 61, align: "left" },
    { label: "NCM/SH", width: 12, align: "center" },
    { label: simples ? "CSOSN" : "CST", width: 7, align: "center" },
    { label: "CFOP", width: 7, align: "center" },
    { label: "UN.", width: 7, align: "center" },
    { label: "QTD.", width: 13, align: "right" },
    { label: "V.UNIT.", width: 14, align: "right" },
    { label: "V.TOTAL", width: 14, align: "right" },
    { label: "BC.ICMS", width: 14, align: "right" },
    { label: "V.ICMS", width: 12, align: "right" },
    { label: "V.IPI", width: 11, align: "right" },
    { label: "%ICMS", width: 6, align: "right" },
    { label: "%IPI", width: 6, align: "right" },
  ];
}

function itemDescription(det: Element) {
  const prod = child(det, "prod");
  const icms = child(det, "imposto/ICMS")?.children[0];
  const lines = [text(prod, "xProd")];

  if (text(prod, "cBenef")) lines.push(`cBenef: ${text(prod, "cBenef")}`);
  if (text(prod, "veicProd/chassi")) lines.push(`Chassi: ${text(prod, "veicProd/chassi")}`);
  for (const lot of children(prod, "rastro")) {
    lines.push(`Lote: ${text(lot, "nLote")} Qtd: ${number(text(lot, "qLote"), 0, 3)} Fab: ${dateBr(text(lot, "dFab"))} Val: ${dateBr(text(lot, "dVal"))}`);
  }
  // Quando a unidade tributavel difere da comercial, o DANFE precisa mostrar as duas.
  if (text(prod, "uTrib") !== text(prod, "uCom") || Number(text(prod, "qTrib")) !== Number(text(prod, "qCom"))) {
    lines.push(`Tributável: ${number(text(prod, "qTrib"), 4)} ${text(prod, "uTrib")} x ${number(text(prod, "vUnTrib"), 4, 10)}`);
  }
  if (Number(text(icms, "vICMSST")) > 0) {
    lines.push(`ICMS ST: BC ${money(text(icms, "vBCST"))} Alíq. ${money(text(icms, "pICMSST"))}% Valor ${money(text(icms, "vICMSST"))}`);
  }
  if (Number(text(prod, "vDesc")) > 0) lines.push(`Desconto: ${money(text(prod, "vDesc"))}`);
  if (text(det, "infAdProd")) lines.push(text(det, "infAdProd"));
  return lines.join("\n");
}

function itemCells(det: Element, columns: Column[], fonts: Fonts): ItemChunk {
  const prod = child(det, "prod");
  const icms = child(det, "imposto/ICMS")?.children[0];
  const ipi = child(det, "imposto/IPI/IPITrib");
  const values = [
    text(prod, "cProd"),
    itemDescription(det),
    text(prod, "NCM"),
    `${text(icms, "orig")}${text(icms, "CST") || text(icms, "CSOSN")}`,
    text(prod, "CFOP"),
    text(prod, "uCom"),
    number(text(prod, "qCom"), 4),
    number(text(prod, "vUnCom"), 4, 10),
    money(text(prod, "vProd")),
    money(text(icms, "vBC")),
    money(text(icms, "vICMS")),
    money(text(ipi, "vIPI")),
    money(text(icms, "pICMS")),
    money(text(ipi, "pIPI")),
  ];
  // So codigo e descricao quebram linha; valores encolhem para nunca ficarem partidos.
  const cells = values.map((value, index) =>
    index < 2 ? wrap(value, fonts.regular, itemSize, columns[index].width - 1.4, fonts).map((line) => line.text) : [value],
  );
  return { cells, lines: Math.max(...cells.map((cell) => cell.length)) };
}

function additionalInfo(nfe: Nfe) {
  const { infNFe } = nfe;
  const ide = child(infNFe, "ide");
  const info = child(infNFe, "infAdic");
  const lines: string[] = [];

  if (text(ide, "dhCont")) {
    lines.push(`EMITIDA EM CONTINGÊNCIA em ${dateBr(text(ide, "dhCont"))} ${timeBr(text(ide, "dhCont"))}. Motivo: ${text(ide, "xJust")}`);
  }
  for (const [tag, label] of [["retirada", "Local de retirada"], ["entrega", "Local de entrega"]]) {
    const place = child(infNFe, tag);
    if (place) {
      lines.push(
        `${label}: ${joined([text(place, "xNome"), taxId(place), text(place, "xLgr"), text(place, "nro"), text(place, "xCpl"), text(place, "xBairro"), joined([text(place, "xMun"), text(place, "UF")], " - ")])}`,
      );
    }
  }
  for (const reference of children(ide, "NFref")) {
    const key = text(reference, "refNFe");
    if (key) lines.push(`NF-e referenciada: ${key}`);
  }
  if (text(info, "infAdFisco")) lines.push(`Inf. do fisco: ${text(info, "infAdFisco")}`);
  if (text(info, "infCpl")) lines.push(text(info, "infCpl"));
  for (const note of children(info, "obsCont")) lines.push(`${note.getAttribute("xCampo") ?? ""}: ${text(note, "xTexto")}`);
  return lines.join("\n");
}

const installmentRows = (count: number) => Math.ceil(count / 6);

function firstPageItemsTop(nfe: Nfe) {
  const billing = child(nfe.infNFe, "cobr");
  let y = top + 20 + 32 + rowHeight * 2;
  y += titleHeight + rowHeight * 3;
  if (billing) y += titleHeight + (child(billing, "fat") ? rowHeight : 0) + installmentRows(children(billing, "dup").length) * 4;
  y += titleHeight + rowHeight * 2;
  y += titleHeight + rowHeight * 3;
  return y + titleHeight + tableHeadHeight;
}

const nextPageItemsTop = top + 32 + rowHeight * 2 + titleHeight + tableHeadHeight;
const chunkHeight = (lines: number) => lines * itemLine + 1;

/** Distribui itens e sobra das informacoes complementares nas paginas, antes de desenhar. */
function planPages(nfe: Nfe, columns: Column[], fonts: Fonts) {
  const pages: PagePlan[] = [{ items: [], info: [] }];
  let free = firstPageBottom - firstPageItemsTop(nfe);
  const nextPage = () => {
    pages.push({ items: [], info: [] });
    free = bottom - nextPageItemsTop;
  };

  for (const det of children(nfe.infNFe, "det")) {
    let item = itemCells(det, columns, fonts);
    if (chunkHeight(item.lines) > free) nextPage();
    // Descricao maior que uma pagina inteira: continua na seguinte.
    while (chunkHeight(item.lines) > free) {
      const lines = Math.floor((free - 1) / itemLine);
      pages.at(-1)!.items.push({ cells: item.cells.map((cell) => cell.slice(0, lines)), lines });
      item = { cells: item.cells.map((cell) => cell.slice(lines)), lines: item.lines - lines };
      nextPage();
    }
    pages.at(-1)!.items.push(item);
    free -= chunkHeight(item.lines);
  }

  const info = wrap(additionalInfo(nfe), fonts.regular, infoSize, infoWidth - 1.6, fonts);
  const capacity = Math.floor((infoBoxHeight - 3.5) / infoLine);
  const firstInfo = info.slice(0, capacity).map((line) => line.text);
  const rest = info.slice(capacity).map((line) => line.text + (line.end ? "\n" : " ")).join("");
  let remaining = rest ? wrap(rest, fonts.regular, infoSize, width - 1.6, fonts).map((line) => line.text) : [];

  while (remaining.length) {
    const lines = Math.floor((free - 3.5) / infoLine);
    if (lines < 1) {
      nextPage();
      continue;
    }
    pages.at(-1)!.info = remaining.slice(0, lines);
    remaining = remaining.slice(lines);
    if (remaining.length) nextPage();
  }

  return { pages, firstInfo };
}

function drawReceipt(canvas: Canvas, nfe: Nfe) {
  const { infNFe } = nfe;
  const dest = child(infNFe, "dest");
  const address = child(dest, "enderDest");
  const side = 170;
  canvas.box(left, top, side, 9);
  canvas.text(
    `RECEBEMOS DE ${nfe.issuer} OS PRODUTOS/SERVIÇOS CONSTANTES DA NOTA FISCAL INDICADA AO LADO. EMISSÃO: ${dateBr(nfe.issuedAt)} VALOR TOTAL: ${money(text(infNFe, "total/ICMSTot/vNF"))}`,
    left + 0.8, top + 3, side - 1.6, { size: 5.5, min: 4 },
  );
  canvas.text(
    `DESTINATÁRIO: ${joined([nfe.recipient, text(address, "xLgr"), text(address, "nro"), text(address, "xBairro"), joined([text(address, "xMun"), text(address, "UF")], " - ")])}`,
    left + 0.8, top + 6, side - 1.6, { size: 5.5, min: 4 },
  );
  canvas.field(left, top + 9, 40, "DATA DE RECEBIMENTO", "", {}, 8);
  canvas.field(left + 40, top + 9, side - 40, "IDENTIFICAÇÃO E ASSINATURA DO RECEBEDOR", "", {}, 8);
  canvas.box(left + side, top, width - side, 17);
  canvas.text("NF-e", left + side, top + 5, width - side, { size: 11, bold: true, align: "center" });
  canvas.text(`Nº ${invoiceNumber(nfe.number)}`, left + side + 1, top + 10, width - side - 2, { size: 9.5, bold: true, align: "center" });
  canvas.text(`SÉRIE ${nfe.series}`, left + side, top + 14.5, width - side, { size: 9.5, bold: true, align: "center" });
  canvas.line(left, top + 18.5, left + width, top + 18.5, true);
  return top + 20;
}

function drawHeader(canvas: Canvas, nfe: Nfe, y: number, page: number, total: number, fonts: Fonts) {
  const { infNFe } = nfe;
  const emit = child(infNFe, "emit");
  const address = child(emit, "enderEmit");
  const issuerWidth = 79;
  const middleWidth = 34;
  const right = left + issuerWidth + middleWidth;
  const rightWidth = width - issuerWidth - middleWidth;
  const height = 32;

  canvas.box(left, y, issuerWidth, height);
  let nameSize = 12;
  let name = wrap(nfe.issuer, fonts.bold, nameSize, issuerWidth - 4, fonts);
  while (name.length > 2 && nameSize > 7) {
    nameSize -= 1;
    name = wrap(nfe.issuer, fonts.bold, nameSize, issuerWidth - 4, fonts);
  }
  const addressLines = [
    joined([text(address, "xLgr"), text(address, "nro"), text(address, "xCpl")]),
    text(address, "xBairro"),
    joined([joined([text(address, "xMun"), text(address, "UF")], " - "), cep(text(address, "CEP"))], "  CEP "),
    text(address, "fone") ? `Fone: ${phone(text(address, "fone"))}` : "",
  ].filter(Boolean);
  let line = y + 6;
  for (const part of name.slice(0, 3)) {
    canvas.text(part.text, left + 2, line, issuerWidth - 4, { size: nameSize, bold: true, align: "center" });
    line += nameSize * 0.42;
  }
  line += 1.5;
  for (const part of addressLines) {
    canvas.text(part, left + 2, line, issuerWidth - 4, { size: 8, align: "center" });
    line += 3.6;
  }

  const middle = left + issuerWidth;
  canvas.box(middle, y, middleWidth, height);
  canvas.text("DANFE", middle, y + 4.6, middleWidth, { size: 12, bold: true, align: "center" });
  ["DOCUMENTO AUXILIAR", "DA NOTA FISCAL", "ELETRÔNICA"].forEach((label, index) =>
    canvas.text(label, middle, y + 7.6 + index * 2.7, middleWidth, { size: 7, align: "center" }),
  );
  canvas.text("0 - ENTRADA", middle + 2, y + 17, 20, { size: 7.5 });
  canvas.text("1 - SAÍDA", middle + 2, y + 20, 20, { size: 7.5 });
  canvas.box(middle + 25, y + 14.5, 5.5, 5.5);
  canvas.text(text(infNFe, "ide/tpNF"), middle + 25, y + 18.6, 5.5, { size: 10, bold: true, align: "center" });
  canvas.text(`Nº ${invoiceNumber(nfe.number)}`, middle + 2, y + 24, middleWidth - 4, { size: 9, bold: true });
  canvas.text(`SÉRIE ${nfe.series}`, middle + 2, y + 27.3, middleWidth - 4, { size: 8, bold: true });
  canvas.text(`FOLHA ${page}/${total}`, middle + 2, y + 30.6, middleWidth - 4, { size: 8, bold: true });

  canvas.box(right, y, rightWidth, 12);
  canvas.barcode(nfe.key, right + 4, y + 1.5, rightWidth - 8, 9);
  canvas.field(right, y + 12, rightWidth, "CHAVE DE ACESSO", nfe.key.replace(/(.{4})(?=.)/g, "$1 "), { size: 8, bold: true, align: "center" });
  canvas.box(right, y + 12 + rowHeight, rightWidth, height - 12 - rowHeight);
  ["Consulta de autenticidade no portal nacional da NF-e", "www.nfe.fazenda.gov.br/portal", "ou no site da Sefaz autorizadora"].forEach((label, index) =>
    canvas.text(label, right + 1, y + 22.5 + index * 3.6, rightWidth - 2, { size: 8.5, align: "center" }),
  );

  y = canvas.fields(y + height, [
    [113, "NATUREZA DA OPERAÇÃO", text(infNFe, "ide/natOp")],
    [87, "PROTOCOLO DE AUTORIZAÇÃO DE USO", nfe.protocol || "SEM PROTOCOLO NO XML", { bold: true, align: "center" }],
  ]);
  return canvas.fields(y, [
    [67, "INSCRIÇÃO ESTADUAL", text(emit, "IE")],
    [67, "INSCRIÇÃO ESTADUAL DO SUBST. TRIB.", text(emit, "IEST")],
    [66, "CNPJ / CPF", taxId(emit)],
  ]);
}

function drawFirstPageBlocks(canvas: Canvas, nfe: Nfe, y: number) {
  const { infNFe } = nfe;
  const dest = child(infNFe, "dest");
  const address = child(dest, "enderDest");
  const leaving = text(infNFe, "ide/dhSaiEnt") || text(infNFe, "ide/dSaiEnt");
  const amount: TextOptions = { align: "right" };

  y = canvas.title(y, "DESTINATÁRIO / REMETENTE");
  y = canvas.fields(y, [
    [134, "NOME / RAZÃO SOCIAL", nfe.recipient],
    [36, "CNPJ / CPF", taxId(dest)],
    [30, "DATA DA EMISSÃO", dateBr(nfe.issuedAt)],
  ]);
  y = canvas.fields(y, [
    [95, "ENDEREÇO", joined([text(address, "xLgr"), text(address, "nro"), text(address, "xCpl")])],
    [50, "BAIRRO / DISTRITO", text(address, "xBairro")],
    [25, "CEP", cep(text(address, "CEP"))],
    [30, "DATA DA ENTRADA / SAÍDA", dateBr(leaving)],
  ]);
  y = canvas.fields(y, [
    [70, "MUNICÍPIO", text(address, "xMun")],
    [40, "FONE / FAX", phone(text(address, "fone"))],
    [10, "UF", text(address, "UF")],
    [50, "INSCRIÇÃO ESTADUAL", text(dest, "IE")],
    [30, "HORA DE ENTRADA / SAÍDA", timeBr(leaving) || text(infNFe, "ide/hSaiEnt")],
  ]);

  const billing = child(infNFe, "cobr");
  if (billing) {
    y = canvas.title(y, "FATURA / DUPLICATAS");
    const invoice = child(billing, "fat");
    if (invoice) {
      y = canvas.fields(y, [
        [50, "NÚMERO", text(invoice, "nFat")],
        [50, "VALOR ORIGINAL", number(text(invoice, "vOrig")), amount],
        [50, "VALOR DO DESCONTO", number(text(invoice, "vDesc")), amount],
        [50, "VALOR LÍQUIDO", number(text(invoice, "vLiq")), amount],
      ]);
    }
    const installments = children(billing, "dup");
    const cell = width / 6;
    installments.forEach((item, index) => {
      const x = left + (index % 6) * cell;
      const rowTop = y + Math.floor(index / 6) * 4;
      canvas.box(x, rowTop, cell, 4);
      canvas.text(joined([text(item, "nDup"), dateBr(text(item, "dVenc")), money(text(item, "vDup"))], "  "), x + 0.8, rowTop + 2.9, cell - 1.6, { size: 7 });
    });
    y += installmentRows(installments.length) * 4;
  }

  const total = child(infNFe, "total/ICMSTot");
  const sixth = width / 6;
  const totalField = (label: string, tag: string, bold = false): [number, string, string, TextOptions] => [sixth, label, money(text(total, tag)), { ...amount, bold }];
  y = canvas.title(y, "CÁLCULO DO IMPOSTO");
  y = canvas.fields(y, [
    totalField("BASE DE CÁLCULO DO ICMS", "vBC"),
    totalField("VALOR DO ICMS", "vICMS"),
    totalField("BASE DE CÁLCULO DO ICMS ST", "vBCST"),
    totalField("VALOR DO ICMS ST", "vST"),
    totalField("VALOR APROX. TRIBUTOS", "vTotTrib"),
    totalField("VALOR TOTAL DOS PRODUTOS", "vProd"),
  ]);
  y = canvas.fields(y, [
    totalField("VALOR DO FRETE", "vFrete"),
    totalField("VALOR DO SEGURO", "vSeg"),
    totalField("DESCONTO", "vDesc"),
    totalField("OUTRAS DESPESAS ACESSÓRIAS", "vOutro"),
    totalField("VALOR DO IPI", "vIPI"),
    totalField("VALOR TOTAL DA NOTA", "vNF", true),
  ]);

  const transport = child(infNFe, "transp");
  const carrier = child(transport, "transporta");
  const vehicle = child(transport, "veicTransp");
  const volumes = children(transport, "vol");
  const sum = (tag: string, decimals: number) => {
    const values = volumes.map((volume) => text(volume, tag)).filter(Boolean);
    return values.length ? number(String(values.reduce((acc, value) => acc + Number(value), 0)), decimals) : "";
  };
  const common = (tag: string) => {
    const values = new Set(volumes.map((volume) => text(volume, tag)).filter(Boolean));
    return values.size > 1 ? "DIVERSOS" : ([...values][0] ?? "");
  };
  y = canvas.title(y, "TRANSPORTADOR / VOLUMES TRANSPORTADOS");
  y = canvas.fields(y, [
    [84, "NOME / RAZÃO SOCIAL", text(carrier, "xNome")],
    [32, "FRETE POR CONTA", freightLabels[text(transport, "modFrete")] ?? text(transport, "modFrete")],
    [18, "CÓDIGO ANTT", text(vehicle, "RNTC")],
    [22, "PLACA DO VEÍCULO", text(vehicle, "placa")],
    [8, "UF", text(vehicle, "UF")],
    [36, "CNPJ / CPF", taxId(carrier)],
  ]);
  y = canvas.fields(y, [
    [84, "ENDEREÇO", text(carrier, "xEnder")],
    [72, "MUNICÍPIO", text(carrier, "xMun")],
    [8, "UF", text(carrier, "UF")],
    [36, "INSCRIÇÃO ESTADUAL", text(carrier, "IE")],
  ]);
  return canvas.fields(y, [
    [25, "QUANTIDADE", sum("qVol", 0)],
    [35, "ESPÉCIE", common("esp")],
    [35, "MARCA", common("marca")],
    [35, "NUMERAÇÃO", common("nVol")],
    [35, "PESO BRUTO", sum("pesoB", 3), amount],
    [35, "PESO LÍQUIDO", sum("pesoL", 3), amount],
  ]);
}

function drawItems(canvas: Canvas, columns: Column[], plan: PagePlan, y: number, limit: number) {
  y = canvas.title(y, "DADOS DO PRODUTO / SERVIÇO");
  canvas.box(left, y, width, limit - y);

  const start = y;
  let x = left;
  for (const column of columns) {
    canvas.text(column.label, x + 0.3, y + 2.8, column.width - 0.6, { size: 5.5, min: 3.5, bold: true, align: "center" });
    x += column.width;
  }
  y += tableHeadHeight;
  canvas.line(left, y, left + width, y);

  for (const item of plan.items) {
    x = left;
    columns.forEach((column, index) => {
      item.cells[index].forEach((value, line) =>
        canvas.text(value, x + 0.6, y + 2.3 + line * itemLine, column.width - 1.2, { size: itemSize, min: 3, align: column.align }),
      );
      x += column.width;
    });
    y += chunkHeight(item.lines);
    canvas.line(left, y, left + width, y);
  }

  x = left;
  for (const column of columns.slice(0, -1)) {
    x += column.width;
    canvas.line(x, start, x, y);
  }

  if (plan.info.length) {
    canvas.text("CONTINUAÇÃO DAS INFORMAÇÕES COMPLEMENTARES", left + 0.8, y + 2.2, width, { size: 5 });
    plan.info.forEach((line, index) => canvas.text(line, left + 0.8, y + 5 + index * infoLine, width - 1.6, { size: infoSize }));
  }
}

function drawFooter(canvas: Canvas, nfe: Nfe, info: string[]) {
  const service = child(nfe.infNFe, "total/ISSQNtot");
  let y = canvas.title(firstPageBottom, "CÁLCULO DO ISSQN");
  y = canvas.fields(y, [
    [50, "INSCRIÇÃO MUNICIPAL", text(nfe.infNFe, "emit/IM")],
    [50, "VALOR TOTAL DOS SERVIÇOS", number(text(service, "vServ")), { align: "right" }],
    [50, "BASE DE CÁLCULO DO ISSQN", number(text(service, "vBC")), { align: "right" }],
    [50, "VALOR DO ISSQN", number(text(service, "vISS")), { align: "right" }],
  ]);
  y = canvas.title(y, "DADOS ADICIONAIS");
  canvas.field(left, y, infoWidth, "INFORMAÇÕES COMPLEMENTARES", "", {}, infoBoxHeight);
  canvas.field(left + infoWidth, y, width - infoWidth, "RESERVADO AO FISCO", "", {}, infoBoxHeight);
  info.forEach((line, index) => canvas.text(line, left + 0.8, y + 5 + index * infoLine, infoWidth - 1.6, { size: infoSize }));
}

function watermarkFor(nfe: Nfe) {
  if (nfe.status === "cancelada") return "NF-e CANCELADA";
  if (nfe.status === "denegada") return "USO DENEGADO";
  if (nfe.homologation) return "SEM VALOR FISCAL";
  if (nfe.status === "sem-protocolo") return "SEM AUTORIZAÇÃO";
  return "";
}

function drawDanfe(document: PDFDocument, fonts: Fonts, nfe: Nfe) {
  const columns = itemColumns(nfe);
  const { pages, firstInfo } = planPages(nfe, columns, fonts);

  pages.forEach((plan, index) => {
    const canvas = new Canvas(document.addPage([pageWidth * mm, pageHeight * mm]), fonts);
    const first = index === 0;
    let y = first ? drawReceipt(canvas, nfe) : top;
    y = drawHeader(canvas, nfe, y, index + 1, pages.length, fonts);
    if (first) y = drawFirstPageBlocks(canvas, nfe, y);
    drawItems(canvas, columns, plan, y, first ? firstPageBottom : bottom);
    if (first) drawFooter(canvas, nfe, firstInfo);
    const watermark = watermarkFor(nfe);
    if (watermark) canvas.watermark(watermark);
  });
}

export async function createDanfeDocument() {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.TimesRoman);
  const bold = await document.embedFont(StandardFonts.TimesRomanBold);
  const fonts: Fonts = { regular, bold, charset: new Set(regular.getCharacterSet()) };
  document.setCreator("eepy - Linha Ágil");

  return {
    add: (nfe: Nfe) => drawDanfe(document, fonts, nfe),
    save: async (title: string) => {
      document.setTitle(title);
      return (await document.save()) as Uint8Array<ArrayBuffer>;
    },
  };
}
