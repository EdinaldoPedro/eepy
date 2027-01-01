// DANFE NFC-e em formato de cupom.
// Fonte: Manual de Especificacoes Tecnicas do DANFE NFC-e e QR Code, versao 6.1 (dezembro/2026),
// Portal Nacional da NF-e. Os numeros romanos abaixo sao as divisoes do item 3.1 do manual.

import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import qrcode from "qrcode-generator";
import { cep, joined, mm, money, number, printable, taxId, textWidth, type Align, type Fonts } from "./pdf-comum";
import { child, children, dateBr, qrCodeOf, text, timeBr, type Nfe } from "./nfe-xml";

export type NfceOptions = { paper: 80 | 58; summarized: boolean };

type Span = { text: string; bold?: boolean };
type RichOptions = { size?: number; align?: Align; x?: number; width?: number; color?: typeof black };
type Operation = { y: number; draw: (page: PDFPage, toY: (y: number) => number) => void };

const black = rgb(0, 0, 0);
const red = rgb(0.75, 0.1, 0.1);
// Acima disso alguns leitores de PDF recusam a pagina (limite do formato: 5080 mm).
const maxPageHeight = 3000;

// Tabela de Meios de Pagamento do Portal Nacional, publicada em 06/03/2026 (nomes abreviados).
const paymentLabels: Record<string, string> = {
  "01": "Dinheiro",
  "02": "Cheque",
  "03": "Cartão de Crédito",
  "04": "Cartão de Débito",
  "05": "Cartão da Loja / Crediário",
  "10": "Vale Alimentação",
  "11": "Vale Refeição",
  "12": "Vale Presente",
  "13": "Vale Combustível",
  "14": "Duplicata Mercantil",
  "15": "Boleto Bancário",
  "16": "Depósito Bancário",
  "17": "PIX - Dinâmico",
  "18": "TED",
  "19": "Programa de fidelidade / Cashback / Crédito Virtual",
  "20": "PIX - Estático",
  "21": "Crédito em Loja",
  "22": "Pagamento Eletrônico não Informado",
  "23": "PIX - Automático",
  "24": "TEF - Book Transfer",
  "90": "Sem Pagamento",
  "91": "Pagamento Posterior",
  "99": "Outros",
};

const value = (root: Element | undefined, path: string) => Number(text(root, path)) || 0;
const cents = (amount: number) => Math.round(amount * 100);

class Receipt {
  y: number;
  readonly margin: number;
  readonly width: number;
  readonly size: number;
  private operations: Operation[] = [];
  private breaks: number[] = [];

  constructor(
    private fonts: Fonts,
    private paper: number,
  ) {
    // O manual pede margem lateral minima de 2 mm.
    this.margin = paper === 80 ? 4 : 3;
    this.width = paper - this.margin * 2;
    this.size = paper === 80 ? 7.5 : 6.5;
    this.y = this.margin;
  }

  private font(bold?: boolean) {
    return bold ? this.fonts.bold : this.fonts.regular;
  }

  gap(height: number) {
    this.y += height;
  }

  /** Ponto em que um cupom muito longo pode ser dividido em outra pagina. */
  allowBreak() {
    this.breaks.push(this.y);
  }

  private lineHeight(size: number) {
    return size * 0.43;
  }

  /** Paragrafo com trechos em negrito, quebrado na largura disponivel. */
  rich(spans: Span[], { size = this.size, align = "left", x = this.margin, width = this.width, color = black }: RichOptions = {}) {
    const limit = width * mm;
    const space = textWidth(this.fonts.regular, " ", size);
    const lines: Array<Array<{ text: string; bold?: boolean; width: number }>> = [[]];
    let used = 0;

    const add = (word: string, bold?: boolean) => {
      const wordWidth = textWidth(this.font(bold), word, size);
      const line = lines[lines.length - 1];
      if (line.length && used + space + wordWidth > limit) {
        lines.push([]);
        used = 0;
      } else if (line.length) {
        used += space;
      }
      lines[lines.length - 1].push({ text: word, bold, width: wordWidth });
      used += wordWidth;
    };

    for (const span of spans) {
      for (let word of printable(span.text, this.fonts).split(" ").filter(Boolean)) {
        while (textWidth(this.font(span.bold), word, size) > limit) {
          let cut = word.length - 1;
          while (cut > 1 && textWidth(this.font(span.bold), word.slice(0, cut), size) > limit) cut -= 1;
          add(word.slice(0, cut), span.bold);
          word = word.slice(cut);
        }
        add(word, span.bold);
      }
    }

    for (const line of lines) {
      if (!line.length) continue;
      const total = line.reduce((sum, word) => sum + word.width, 0) + space * (line.length - 1);
      const start = x * mm + (align === "center" ? (limit - total) / 2 : align === "right" ? limit - total : 0);
      const baseline = this.y + size * 0.32;
      this.operations.push({
        y: this.y,
        draw: (page, toY) => {
          let position = start;
          for (const word of line) {
            page.drawText(word.text, { x: position, y: toY(baseline), size, font: this.font(word.bold), color });
            position += word.width + space;
          }
        },
      });
      this.y += this.lineHeight(size);
    }
  }

  paragraph(content: string, options: RichOptions & { bold?: boolean } = {}) {
    if (content) this.rich([{ text: content, bold: options.bold }], options);
  }

  /** Rotulo a esquerda e valor a direita na mesma linha. */
  row(label: string, amount: string, { bold = false, size = this.size, indent = 0 } = {}) {
    const amountWidth = textWidth(this.font(bold), amount, size) / mm;
    const start = this.y;
    this.rich([{ text: amount, bold }], { size, align: "right" });
    const afterAmount = this.y;
    this.y = start;
    this.rich([{ text: label, bold }], { size, x: this.margin + indent, width: this.width - indent - amountWidth - 2 });
    this.y = Math.max(this.y, afterAmount);
  }

  rule() {
    const y = this.y + 0.8;
    this.operations.push({
      y: this.y,
      draw: (page, toY) =>
        page.drawLine({ start: { x: this.margin * mm, y: toY(y) }, end: { x: (this.margin + this.width) * mm, y: toY(y) }, thickness: 0.4, color: black, dashArray: [2, 1.5] }),
    });
    this.y += 2;
  }

  /** Desenha uma moldura em volta do que for escrito por content. */
  boxed(content: () => void, color = black) {
    const start = this.y;
    this.y += 1;
    content();
    this.y += 1;
    const height = this.y - start;
    this.operations.push({
      y: start,
      draw: (page, toY) =>
        page.drawRectangle({ x: this.margin * mm, y: toY(start + height), width: this.width * mm, height: height * mm, borderColor: color, borderWidth: 0.6 }),
    });
    this.y += 1;
  }

  qrCode(content: string, x: number, y: number, size: number, quiet: number) {
    const code = buildQrCode(content);
    const count = code.getModuleCount();
    const unit = ((size - quiet * 2) * mm) / count;
    let path = "";
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        if (!code.isDark(row, column)) continue;
        const start = column;
        while (column + 1 < count && code.isDark(row, column + 1)) column += 1;
        path += `M${start} ${row}h${column - start + 1}v1h-${column - start + 1}z`;
      }
    }
    this.operations.push({
      y,
      draw: (page, toY) => page.drawSvgPath(path, { x: (x + quiet) * mm, y: toY(y + quiet), scale: unit, color: black, borderWidth: 0 }),
    });
  }

  render(document: PDFDocument, watermark: string) {
    const end = this.y + this.margin;
    let start = 0;
    while (start < end) {
      let stop = end;
      if (end - start > maxPageHeight) {
        stop = this.breaks.filter((point) => point > start && point - start <= maxPageHeight - this.margin).at(-1) ?? end;
      }
      const shift = start ? this.margin : 0;
      const height = stop - start + shift + (stop < end ? this.margin : 0);
      const page = document.addPage([this.paper * mm, height * mm]);
      const from = start;
      const toY = (y: number) => (height - (y - from + shift)) * mm;
      for (const operation of this.operations) if (operation.y >= from && operation.y < stop) operation.draw(page, toY);
      if (watermark) this.drawWatermark(page, watermark, height);
      start = stop;
    }
  }

  private drawWatermark(page: PDFPage, content: string, height: number) {
    const font = this.fonts.bold;
    const size = ((this.paper - 6) * mm * Math.SQRT2 * 0.85) / textWidth(font, content, 1);
    const half = (Math.SQRT1_2 * textWidth(font, content, size)) / 2;
    page.drawText(content, {
      x: (this.paper * mm) / 2 - half + size * 0.25,
      y: (Math.min(height, 200) / 2 + Math.max(0, height - 200)) * mm - half - size * 0.25,
      size,
      font,
      rotate: degrees(45),
      color: red,
      opacity: 0.18,
    });
  }
}

/** Item 4.5.2 do manual: correcao de erros nivel M. */
export function buildQrCode(content: string) {
  const code = qrcode(0, "M");
  code.addData(content, "Byte");
  code.make();
  return code;
}

/** O manual pede hora local do emitente: usa o fuso da emissao, que pode diferir do usado pela SEFAZ. */
export function inOffsetOf(moment: string, reference: string) {
  const offset = /([+-])(\d{2}):(\d{2})$/.exec(reference);
  const time = Date.parse(moment);
  if (!offset || Number.isNaN(time) || !/(?:Z|[+-]\d{2}:\d{2})$/.test(moment)) return moment;
  const minutes = (Number(offset[2]) * 60 + Number(offset[3])) * (offset[1] === "-" ? -1 : 1);
  return new Date(time + minutes * 60_000).toISOString().slice(0, 19);
}

const moment = (content: string) => `${dateBr(content)} ${timeBr(content)}`;

function addressOf(root: Element | undefined) {
  const zip = text(root, "CEP");
  return joined(
    [joined([text(root, "xLgr"), text(root, "nro"), text(root, "xCpl"), text(root, "xBairro")]), text(root, "xMun"), text(root, "UF"), zip ? `CEP: ${cep(zip)}` : ""],
    " - ",
  );
}

function itemTaxes(det: Element) {
  const taxes = child(det, "imposto");
  const group = child(taxes, "IBSCBS");
  return (
    value(group, "gIBSCBS/vIBS") +
    value(group, "gIBSCBS/gCBS/vCBS") +
    value(group, "gIBSCBSMono/vTotIBSMonoItem") +
    value(group, "gIBSCBSMono/vTotCBSMonoItem") +
    value(taxes, "IS/vIS")
  );
}

/**
 * Ate 2026 o IBS, a CBS e o IS nao somam no total (NT 2025.002). Quando passam a somar, o valor a
 * pagar e o vNFTot e o manual manda exibir os itens com esses tributos dentro do preco. Isso so e
 * feito se a conta fechar exatamente com o vNFTot; senao ficam os valores do XML.
 */
export function totalsOf(nfe: Nfe) {
  const total = child(nfe.infNFe, "total");
  const icms = child(total, "ICMSTot");
  const items = children(nfe.infNFe, "det");
  const counted = items.filter((det) => text(det, "prod/indTot") !== "0");
  const extras = [
    { label: "Desconto", amount: -value(icms, "vDesc") },
    { label: "Frete", amount: value(icms, "vFrete") },
    { label: "Seguro", amount: value(icms, "vSeg") },
    { label: "Outras despesas", amount: value(icms, "vOutro") },
  ].filter((extra) => extra.amount);
  const extrasSum = extras.reduce((sum, extra) => sum + extra.amount, 0);
  const products = counted.reduce((sum, det) => sum + value(det, "prod/vProd"), 0);
  const taxes = counted.reduce((sum, det) => sum + itemTaxes(det), 0);
  const invoice = value(icms, "vNF");
  const payable = value(total, "vNFTot") || invoice;
  const taxesAdded = payable !== invoice;
  const taxesInPrice = taxesAdded && cents(products + taxes + extrasSum) === cents(payable);
  const gross = products + (taxesInPrice ? taxes : 0);

  return { items, extras, gross, payable, taxesAdded, taxesInPrice, other: cents(payable - gross - extrasSum) / 100 };
}

function drawHeader(receipt: Receipt, nfe: Nfe) {
  const emit = child(nfe.infNFe, "emit");
  const center: RichOptions = { align: "center" };
  receipt.rich([{ text: `${text(emit, "CNPJ") ? "CNPJ" : "CPF"}: ${taxId(emit)}` }, { text: nfe.issuer, bold: true }], center);
  receipt.paragraph(addressOf(child(emit, "enderEmit")), center);
  receipt.paragraph("Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica", { ...center, bold: true });
}

function drawItems(receipt: Receipt, items: Element[], taxesInPrice: boolean) {
  receipt.rule();
  receipt.paragraph("Código  Descrição", { bold: true });
  receipt.row("Qtde  UN  x  Vl Unit", "Vl Total", { bold: true, indent: 4 });
  for (const det of items) {
    receipt.allowBreak();
    receipt.gap(0.6);
    const prod = child(det, "prod");
    const quantity = value(prod, "qCom");
    const total = value(prod, "vProd") + (taxesInPrice ? itemTaxes(det) : 0);
    const unit = taxesInPrice && quantity ? number(String(total / quantity), 2, 4) : number(text(prod, "vUnCom"), 2, 10);
    receipt.paragraph(`${text(prod, "cProd")}  ${text(prod, "xProd")}`);
    receipt.row(`${number(text(prod, "qCom"), 0, 4)} ${text(prod, "uCom")} x ${unit}`, money(String(total)), { indent: 4 });
    for (const [tag, label, sign] of [["vDesc", "Desconto", -1], ["vFrete", "Frete", 1], ["vSeg", "Seguro", 1], ["vOutro", "Outras despesas", 1]] as const) {
      if (value(prod, tag)) receipt.row(label, money(String(value(prod, tag) * sign)), { indent: 4 });
    }
  }
}

function drawTotals(receipt: Receipt, nfe: Nfe, totals: ReturnType<typeof totalsOf>) {
  receipt.rule();
  receipt.row("Qtde. total de itens", String(totals.items.length));
  receipt.row("Valor total R$", money(String(totals.gross)));
  for (const { label, amount } of totals.extras) receipt.row(`${label} R$`, money(String(amount)));
  if (totals.other) receipt.row("Outros valores do total da nota R$", money(String(totals.other)));
  receipt.row("Valor a Pagar R$", money(String(totals.payable)), { bold: true, size: receipt.size + 1.5 });

  const payment = child(nfe.infNFe, "pag");
  receipt.gap(0.8);
  receipt.row("FORMA PAGAMENTO", "VALOR PAGO R$", { bold: true });
  for (const item of children(payment, "detPag")) {
    const code = text(item, "tPag");
    receipt.row(text(item, "xPag") || paymentLabels[code] || `Código ${code}`, money(text(item, "vPag")));
  }
  if (text(payment, "vTroco")) receipt.row("Troco R$", money(text(payment, "vTroco")));
}

function drawTaxes(receipt: Receipt, nfe: Nfe, taxesAdded: boolean) {
  const total = child(nfe.infNFe, "total");
  const group = child(total, "IBSCBSTot");
  // So entra tributo que existe no XML: o manual proibe valor ficticio ou estimado.
  const taxes = [
    ["CBS", text(group, "gCBS/vCBS")],
    ["IBS UF", text(group, "gIBS/gIBSUF/vIBSUF")],
    ["IBS Mun", text(group, "gIBS/gIBSMun/vIBSMun")],
    ["IS", text(total, "ISTot/vIS")],
    ["CBS Monof.", text(group, "gMono/vCBSMono")],
    ["IBS Monof.", text(group, "gMono/vIBSMono")],
  ].filter(([, amount]) => amount);
  if (!taxes.length) return;

  const small = receipt.size - 1;
  const inside: RichOptions = { align: "center", size: small, x: receipt.margin + 1, width: receipt.width - 2 };
  receipt.gap(1);
  receipt.boxed(() => {
    receipt.paragraph("TRIBUTOS MERAMENTE INFORMATIVOS", { ...inside, size: receipt.size, bold: true });
    receipt.paragraph(taxesAdded ? "(Já incluídos no valor a pagar)" : "(Não compõem o valor a pagar)", inside);
    receipt.gap(0.5);
    receipt.rich(
      taxes.flatMap(([label, amount], index) => [{ text: `${index ? "| " : ""}${label} R$`, bold: true }, { text: money(amount) }]),
      inside,
    );
    receipt.gap(0.5);
    receipt.paragraph("Valores exibidos apenas para transparência tributária. Não alteram o valor total da nota nem o valor a pagar.", { ...inside, size: small - 0.5 });
  });
}

function drawContingency(receipt: Receipt, options: RichOptions) {
  receipt.paragraph("EMITIDA EM CONTINGÊNCIA", { ...options, size: receipt.size + 2, bold: true });
  receipt.paragraph("Pendente de autorização", options);
}

function drawIdentification(receipt: Receipt, nfe: Nfe, pending: boolean, copy: string, options: RichOptions) {
  const dest = child(nfe.infNFe, "dest");
  const delivery = child(nfe.infNFe, "entrega");
  const document = text(dest, "CNPJ") ? "CNPJ:" : text(dest, "CPF") ? "CPF:" : "Id. Estrangeiro:";
  const consumer = taxId(dest);
  const details = joined([nfe.recipient, addressOf(delivery ?? child(dest, "enderDest"))], " - ");

  if (consumer) receipt.rich([{ text: `CONSUMIDOR ${document}`, bold: true }, { text: `${consumer}${details ? ` - ${details}` : ""}` }], options);
  else receipt.rich([{ text: "CONSUMIDOR NÃO IDENTIFICADO", bold: true }, { text: details ? `- ${details}` : "" }], options);

  receipt.gap(1);
  receipt.paragraph(`NFC-e nº ${nfe.number.padStart(9, "0")}  Série ${nfe.series.padStart(3, "0")}  ${moment(nfe.issuedAt)}${copy ? ` - ${copy}` : ""}`, { ...options, bold: true });
  receipt.gap(1);

  if (pending) {
    drawContingency(receipt, options);
  } else if (text(nfe.infProt, "nProt")) {
    receipt.rich([{ text: "Protocolo de autorização:", bold: true }, { text: text(nfe.infProt, "nProt") }], options);
    receipt.rich([{ text: "Data de autorização:", bold: true }, { text: moment(inOffsetOf(text(nfe.infProt, "dhRecbto"), nfe.issuedAt)) }], options);
  } else {
    receipt.paragraph("SEM PROTOCOLO DE AUTORIZAÇÃO NO XML", { ...options, bold: true });
  }
}

function drawConsultation(receipt: Receipt, nfe: Nfe, paper: number, pending: boolean, copy: string) {
  const center: RichOptions = { align: "center" };
  receipt.allowBreak();
  receipt.gap(1.5);
  receipt.paragraph("Consulte pela Chave de Acesso em", { ...center, bold: true });
  receipt.paragraph(text(nfe.infNFe.parentElement ?? undefined, "infNFeSupl/urlChave") || "(endereço não informado no XML)", center);
  // Os 11 blocos da chave: uma linha no papel de 80 mm, duas no de 58 mm.
  const blocks = nfe.key.match(/.{4}/g) ?? [];
  if (paper === 80) {
    receipt.paragraph(blocks.join(" "), { ...center, size: receipt.size - 0.5 });
  } else {
    receipt.paragraph(blocks.slice(0, 6).join(" "), center);
    receipt.paragraph(blocks.slice(6).join(" "), center);
  }
  receipt.gap(1.5);

  const content = qrCodeOf(nfe);
  if (!content) {
    drawIdentification(receipt, nfe, pending, copy, center);
    receipt.gap(1.5);
    receipt.boxed(() => receipt.paragraph("QR Code não informado no XML ou diferente desta nota", { ...center, bold: true }));
    return;
  }

  // Item 3.4: minimo de 25 mm, com margem segura de 3 mm ou 10% da dimensao total. O codigo
  // cresce quando tem mais dados (contingencia), para cada ponto continuar legivel.
  const modules = buildQrCode(content).getModuleCount();
  const size = Math.min(receipt.width, Math.max(30, (modules * 0.45) / 0.8));
  const quiet = Math.max(3, size * 0.1);

  if (paper === 80 && size <= 36) {
    const start = receipt.y;
    receipt.qrCode(content, receipt.margin, start, size, quiet);
    receipt.gap(quiet - 1);
    drawIdentification(receipt, nfe, pending, copy, { x: receipt.margin + size, width: receipt.width - size });
    receipt.y = Math.max(receipt.y, start + size);
  } else {
    drawIdentification(receipt, nfe, pending, copy, center);
    receipt.qrCode(content, receipt.margin + (receipt.width - size) / 2, receipt.y, size, quiet);
    receipt.gap(size);
  }
}

function drawMessages(receipt: Receipt, nfe: Nfe) {
  const info = child(nfe.infNFe, "infAdic");
  const center: RichOptions = { align: "center" };
  const taxLoad = text(nfe.infNFe, "total/ICMSTot/vTotTrib");

  if (nfe.homologation) receipt.paragraph("EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO – SEM VALOR FISCAL", { ...center, bold: true });
  receipt.paragraph(text(info, "infAdFisco"), center);
  receipt.paragraph(text(nfe.infProt, "xMsg"), center);
  if (Number(taxLoad)) receipt.paragraph(`Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ ${money(taxLoad)}`, { ...center, size: receipt.size - 0.5 });
  receipt.paragraph(text(info, "infCpl"), center);
}

function drawNfce(document: PDFDocument, fonts: Fonts, nfe: Nfe, { paper, summarized }: NfceOptions) {
  const pending = nfe.status === "sem-protocolo" && text(nfe.infNFe, "ide/tpEmis") === "9";
  const totals = totalsOf(nfe);

  // Item 3.1.8: em contingencia sai tambem a via do estabelecimento.
  for (const copy of pending ? ["Via do Consumidor", "Via do Estabelecimento"] : [""]) {
    const receipt = new Receipt(fonts, paper);
    drawHeader(receipt, nfe);
    if (pending) {
      receipt.rule();
      drawContingency(receipt, { align: "center" });
    }
    if (nfe.status === "cancelada" || nfe.status === "denegada") {
      receipt.gap(1);
      receipt.boxed(() => {
        receipt.paragraph("INVÁLIDO", { align: "center", size: receipt.size + 5, bold: true, color: red });
        receipt.paragraph(nfe.status === "cancelada" ? "Nota cancelada pelo emitente" : "Uso denegado", { align: "center", bold: true, color: red });
      }, red);
    }
    if (!summarized) drawItems(receipt, totals.items, totals.taxesInPrice);
    receipt.allowBreak();
    drawTotals(receipt, nfe, totals);
    drawTaxes(receipt, nfe, totals.taxesAdded);
    drawConsultation(receipt, nfe, paper, pending, copy);
    receipt.gap(1);
    drawMessages(receipt, nfe);
    receipt.render(document, nfe.status === "cancelada" ? "CANCELADA" : nfe.status === "denegada" ? "DENEGADA" : "");
  }
}

export async function createNfceDocument(options: NfceOptions) {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const fonts: Fonts = { regular, bold, charset: new Set(regular.getCharacterSet()) };
  document.setCreator("eepy - Linha Ágil");

  return {
    add: (nfe: Nfe) => drawNfce(document, fonts, nfe, options),
    save: async (title: string) => {
      document.setTitle(title);
      return (await document.save()) as Uint8Array<ArrayBuffer>;
    },
  };
}
