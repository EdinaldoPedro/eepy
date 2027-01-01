/** Gera arquivos .xlsx (Office Open XML) no navegador, sem dependencias. */

const MOEDA = '#,##0.00;[Red]-#,##0.00;"-"??';
const AZUL = "FF0F2A3D";
const CIANO = "FF0E7490";
const CINZA = "FF64748B";

type Definicao = {
  formato?: string;
  negrito?: boolean;
  cor?: string;
  tamanho?: number;
  fundo?: string;
  alinhar?: "left" | "center" | "right";
  quebrar?: boolean;
  borda?: boolean;
};

const definicoes = {
  texto: {},
  quebra: { quebrar: true },
  centro: { alinhar: "center" },
  inteiro: { formato: "#,##0" },
  quantidade: { formato: "#,##0.####" },
  moeda: { formato: MOEDA },
  unitario: { formato: "#,##0.00########" },
  percentual: { formato: "0.00##%" },
  data: { formato: "dd/mm/yyyy", alinhar: "center" },
  dataHora: { formato: "dd/mm/yyyy hh:mm", alinhar: "center" },
  titulo: { negrito: true, tamanho: 16, cor: AZUL },
  subtitulo: { cor: CINZA },
  secao: { negrito: true, tamanho: 12, cor: CIANO },
  cabecalho: { negrito: true, cor: "FFFFFFFF", fundo: AZUL, alinhar: "center", quebrar: true },
  totalTexto: { negrito: true, fundo: "FFE0F2FE" },
  totalMoeda: { negrito: true, fundo: "FFE0F2FE", formato: MOEDA },
  totalInteiro: { negrito: true, fundo: "FFE0F2FE", formato: "#,##0" },
  totalQuantidade: { negrito: true, fundo: "FFE0F2FE", formato: "#,##0.00##" },
  cartaoRotulo: { cor: CINZA, fundo: "FFF1F5F9", tamanho: 9, alinhar: "center", borda: true },
  cartaoMoeda: { negrito: true, tamanho: 14, cor: AZUL, fundo: "FFF1F5F9", alinhar: "center", formato: '"R$" #,##0.00', borda: true },
  cartaoInteiro: { negrito: true, tamanho: 14, cor: AZUL, fundo: "FFF1F5F9", alinhar: "center", formato: "#,##0", borda: true },
  alerta: { cor: "FF9A3412", fundo: "FFFFEDD5" },
} satisfies Record<string, Definicao>;

export type Estilo = keyof typeof definicoes;
export type Valor = string | number | Date | null | undefined;
export type Celula = { valor: Valor; estilo?: Estilo; formula?: string };
export type Aba = {
  nome: string;
  larguras: number[];
  linhas: Array<{ celulas: Celula[]; altura?: number }>;
  /** Linhas e colunas que ficam fixas ao rolar. */
  fixar?: { linhas: number; colunas: number };
  /** Tabela com filtro: linha do cabecalho (1 = primeira) e colunas. */
  tabela?: { cabecalho: number; colunas: string[] };
  /** Barras proporcionais dentro das celulas. */
  barras?: string[];
  mesclas?: string[];
  cor?: string;
  paisagem?: boolean;
};

const nomesEstilos = Object.keys(definicoes) as Estilo[];
const indiceEstilo = new Map(nomesEstilos.map((nome, indice) => [nome, indice + 1]));

function esc(valor: string) {
  return valor
    // Caracteres de controle deixam o arquivo corrompido para o Excel.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .slice(0, 32000)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function coluna(indice: number): string {
  let texto = "";
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) texto = String.fromCharCode(65 + ((n - 1) % 26)) + texto;
  return texto;
}

/** Datas chegam com os campos em UTC para nao mudar com o fuso do computador. */
export function serial(data: Date) {
  return data.getTime() / 86400000 + 25569;
}

function estilosXml() {
  const formatos: string[] = [];
  const fontes = ['<font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>'];
  const fundos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const guardar = (lista: string[], item: string) => {
    const atual = lista.indexOf(item);
    return atual >= 0 ? atual : lista.push(item) - 1;
  };
  const xfs = nomesEstilos.map((nome) => {
    const d: Definicao = definicoes[nome];
    const formato = d.formato ? 164 + guardar(formatos, d.formato) : 0;
    const fonte = guardar(fontes, `<font>${d.negrito ? "<b/>" : ""}<sz val="${d.tamanho ?? 10}"/><color rgb="${d.cor ?? "FF0F172A"}"/><name val="Calibri"/><family val="2"/></font>`);
    const fundo = d.fundo ? guardar(fundos, `<fill><patternFill patternType="solid"><fgColor rgb="${d.fundo}"/></patternFill></fill>`) : 0;
    return `<xf numFmtId="${formato}" fontId="${fonte}" fillId="${fundo}" borderId="${d.borda ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${d.alinhar ? ` horizontal="${d.alinhar}"` : ""}${d.quebrar ? ' wrapText="1"' : ""}/></xf>`;
  });
  const lado = (nome: string) => `<${nome} style="thin"><color rgb="FFCBD5E1"/></${nome}>`;
  return `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="${formatos.length}">${formatos.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join("")}</numFmts><fonts count="${fontes.length}">${fontes.join("")}</fonts><fills count="${fundos.length}">${fundos.join("")}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${["left", "right", "top", "bottom"].map(lado).join("")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length + 1}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xfs.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

function celulaXml(celula: Celula, referencia: string) {
  const { valor, formula } = celula;
  // O formato com casas opcionais deixaria "9," nas quantidades inteiras.
  const nome = celula.estilo === "quantidade" && Number.isInteger(celula.valor) ? "inteiro" : celula.estilo;
  const estilo = nome ? ` s="${indiceEstilo.get(nome)}"` : "";
  const f = formula ? `<f>${esc(formula)}</f>` : "";
  if (valor === null || valor === undefined || valor === "") return estilo ? `<c r="${referencia}"${estilo}/>` : "";
  if (typeof valor === "string") return `<c r="${referencia}"${estilo} t="inlineStr"><is><t xml:space="preserve">${esc(valor)}</t></is></c>`;
  const numero = valor instanceof Date ? serial(valor) : valor;
  return Number.isFinite(numero) ? `<c r="${referencia}"${estilo}>${f}<v>${numero}</v></c>` : "";
}

function abaXml(aba: Aba, temTabela: boolean, primeira: boolean) {
  const linhas = aba.linhas
    .map(({ celulas, altura }, indice) => {
      const numero = indice + 1;
      return `<row r="${numero}"${altura ? ` ht="${altura}" customHeight="1"` : ""}>${celulas.map((celula, c) => celulaXml(celula, `${coluna(c)}${numero}`)).join("")}</row>`;
    })
    .join("");
  const { linhas: fixas = 0, colunas: colFixas = 0 } = aba.fixar ?? {};
  const painel = fixas || colFixas
    ? `<pane${colFixas ? ` xSplit="${colFixas}"` : ""}${fixas ? ` ySplit="${fixas}"` : ""} topLeftCell="${coluna(colFixas)}${fixas + 1}" activePane="${fixas && colFixas ? "bottomRight" : fixas ? "bottomLeft" : "topRight"}" state="frozen"/>`
    : "";
  const barras = (aba.barras ?? [])
    .map((area, i) => `<conditionalFormatting sqref="${area}"><cfRule type="dataBar" priority="${i + 1}"><dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FF7DD3FC"/></dataBar></cfRule></conditionalFormatting>`)
    .join("");
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr>${aba.cor ? `<tabColor rgb="${aba.cor}"/>` : ""}<pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"${primeira ? ' tabSelected="1"' : ""} workbookViewId="0">${painel}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${aba.larguras.map((largura, i) => `<col min="${i + 1}" max="${i + 1}" width="${largura}" customWidth="1"/>`).join("")}</cols><sheetData>${linhas}</sheetData>${aba.mesclas?.length ? `<mergeCells count="${aba.mesclas.length}">${aba.mesclas.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}${barras}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${aba.paisagem === false ? "portrait" : "landscape"}" fitToHeight="0"/>${temTabela ? '<tableParts count="1"><tablePart r:id="rId1"/></tableParts>' : ""}</worksheet>`;
}

function tabelaXml(aba: Aba, id: number) {
  const { cabecalho, colunas } = aba.tabela!;
  const area = `A${cabecalho}:${coluna(colunas.length - 1)}${aba.linhas.length}`;
  return `<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="${id}" name="Tabela${id}" displayName="Tabela${id}" ref="${area}" totalsRowShown="0"><autoFilter ref="${area}"/><tableColumns count="${colunas.length}">${colunas.map((nome, i) => `<tableColumn id="${i + 1}" name="${esc(nome)}"/>`).join("")}</tableColumns><tableStyleInfo name="TableStyleLight1" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>`;
}

const tabelaCrc = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(dados: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i += 1) c = tabelaCrc[(c ^ dados[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

async function compactar(arquivos: Array<[string, string]>) {
  const partes: Array<Uint8Array<ArrayBuffer>> = [];
  const central: Array<Uint8Array<ArrayBuffer>> = [];
  const codificador = new TextEncoder();
  let posicao = 0;
  for (const [caminho, texto] of arquivos) {
    const nome = codificador.encode(caminho);
    const dados = codificador.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${texto}`);
    const corpo = new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const campos = (v: DataView, o: number) => {
      v.setUint16(o, 20, true);
      v.setUint16(o + 2, 0x0800, true);
      v.setUint16(o + 4, 8, true);
      v.setUint16(o + 6, 0, true);
      v.setUint16(o + 8, 0x21, true);
      v.setUint32(o + 10, crc32(dados), true);
      v.setUint32(o + 14, corpo.length, true);
      v.setUint32(o + 18, dados.length, true);
      v.setUint16(o + 22, nome.length, true);
    };
    const local = new Uint8Array(30 + nome.length);
    const vl = new DataView(local.buffer);
    vl.setUint32(0, 0x04034b50, true);
    campos(vl, 4);
    local.set(nome, 30);
    const entrada = new Uint8Array(46 + nome.length);
    const ve = new DataView(entrada.buffer);
    ve.setUint32(0, 0x02014b50, true);
    ve.setUint16(4, 20, true);
    campos(ve, 6);
    ve.setUint32(42, posicao, true);
    entrada.set(nome, 46);
    partes.push(local, corpo);
    central.push(entrada);
    posicao += local.length + corpo.length;
  }
  const fim = new Uint8Array(22);
  const vf = new DataView(fim.buffer);
  vf.setUint32(0, 0x06054b50, true);
  vf.setUint16(8, arquivos.length, true);
  vf.setUint16(10, arquivos.length, true);
  vf.setUint32(12, central.reduce((soma, item) => soma + item.length, 0), true);
  vf.setUint32(16, posicao, true);
  return new Blob([...partes, ...central, fim], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export async function gerarXlsx(abas: Aba[]) {
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pacote = "http://schemas.openxmlformats.org/package/2006/relationships";
  const comTabela = abas.map((aba) => Boolean(aba.tabela) && aba.linhas.length > aba.tabela!.cabecalho);
  const tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const arquivos: Array<[string, string]> = [
    ["[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/>${abas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${tipo}.worksheet+xml"/>${comTabela[i] ? `<Override PartName="/xl/tables/table${i + 1}.xml" ContentType="${tipo}.table+xml"/>` : ""}`).join("")}</Types>`],
    ["_rels/.rels", `<Relationships xmlns="${pacote}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${abas.map((aba, i) => `<sheet name="${esc(aba.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<Relationships xmlns="${pacote}">${abas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${abas.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", estilosXml()],
  ];
  abas.forEach((aba, i) => {
    arquivos.push([`xl/worksheets/sheet${i + 1}.xml`, abaXml(aba, comTabela[i], i === 0)]);
    if (!comTabela[i]) return;
    arquivos.push([`xl/worksheets/_rels/sheet${i + 1}.xml.rels`, `<Relationships xmlns="${pacote}"><Relationship Id="rId1" Type="${rel}/table" Target="../tables/table${i + 1}.xml"/></Relationships>`]);
    arquivos.push([`xl/tables/table${i + 1}.xml`, tabelaXml(aba, i + 1)]);
  });
  return compactar(arquivos);
}
