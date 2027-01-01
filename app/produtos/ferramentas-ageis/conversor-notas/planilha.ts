import {
  countsInTotals,
  documentKindLabels,
  numberValue,
  operationLabel,
  rowField,
  rowFieldBySuffix,
  statusLabels,
  type NoteRow,
  type ProductRow,
  type SelectedDocumentType,
} from "./notas-xml";
import { noteColumns, productColumns } from "./planilha-colunas";
import { coluna, gerarXlsx, type Aba, type Celula, type Estilo, type Valor } from "./xlsx";

type Coluna<T> = {
  titulo: string;
  largura: number;
  estilo?: Estilo;
  valor: (linha: T) => Valor;
  /** Soma na linha de totais, respeitando o filtro. */
  soma?: boolean;
  /** Some da planilha quando nenhuma linha tem valor. */
  opcional?: boolean;
  barras?: boolean;
};

export type DadosPlanilha = {
  tipo: SelectedDocumentType;
  modelo: "produtos" | "notas";
  notas: NoteRow[];
  produtos: ProductRow[];
  avisos: string[];
};

const formasPagamento: Record<string, string> = {
  "01": "Dinheiro", "02": "Cheque", "03": "Cartão de crédito", "04": "Cartão de débito", "05": "Crédito loja",
  "10": "Vale alimentação", "11": "Vale refeição", "12": "Vale presente", "13": "Vale combustível", "14": "Duplicata",
  "15": "Boleto", "16": "Depósito bancário", "17": "PIX dinâmico", "18": "Transferência ou carteira digital",
  "19": "Cashback ou fidelidade", "20": "PIX estático", "21": "Crédito em loja", "22": "Pagamento eletrônico não informado",
  "90": "Sem pagamento", "91": "Pagamento posterior", "99": "Outros",
};

/** Significado dos tres ultimos digitos do CFOP. O primeiro digito diz se e entrada ou saida e de onde. */
const cfops: Record<string, string> = {
  "101": "Produção própria", "102": "Mercadoria de terceiros", "103": "Produção própria, fora do estabelecimento", "104": "Mercadoria de terceiros, fora do estabelecimento",
  "116": "Produção própria, entrega futura", "117": "Mercadoria de terceiros, entrega futura", "118": "Produção própria, por conta e ordem", "119": "Mercadoria de terceiros, por conta e ordem",
  "122": "Produção própria, enviada direto para industrialização", "124": "Industrialização para outra empresa", "125": "Industrialização para outra empresa, sem passar pelo estabelecimento",
  "151": "Transferência de produção própria", "152": "Transferência de mercadoria", "201": "Devolução de produção própria ou de insumo", "202": "Devolução de mercadoria",
  "401": "Produção própria com ST", "403": "Mercadoria com ST, como substituto", "405": "Mercadoria com ST já recolhida", "411": "Devolução de mercadoria com ST",
  "551": "Ativo imobilizado", "552": "Transferência de ativo imobilizado", "556": "Uso ou consumo", "656": "Combustível ou lubrificante para consumidor final",
  "901": "Remessa para industrialização", "902": "Retorno de industrialização", "903": "Retorno de mercadoria não industrializada", "904": "Remessa para venda fora", "905": "Remessa para depósito",
  "908": "Comodato", "909": "Retorno de comodato", "910": "Bonificação, doação ou brinde", "911": "Amostra grátis", "912": "Demonstração", "913": "Retorno de demonstração",
  "914": "Exposição ou feira", "915": "Remessa para conserto", "916": "Retorno de conserto", "917": "Consignação", "918": "Devolução de consignação",
  "923": "Remessa por conta e ordem", "929": "Cupom fiscal", "933": "Serviço com ISS", "949": "Outra saída ou entrada não especificada",
};

function descricaoCfop(cfop: string) {
  const nome = cfops[cfop.slice(1)];
  const origem = { "1": "Entrada no estado", "2": "Entrada de outro estado", "3": "Importação", "5": "Saída no estado", "6": "Saída para outro estado", "7": "Exportação" }[cfop[0]];
  return [origem, nome].filter(Boolean).join(": ");
}

/** Usa a data e a hora escritas no XML, sem converter para o fuso do computador. */
function dataXml(texto: string, comHora = true): Date | null {
  const partes = texto.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!partes) return null;
  const [ano, mes, dia, hora, minuto, segundo] = partes.slice(1).map((parte) => Number(parte ?? 0));
  return new Date(comHora ? Date.UTC(ano, mes - 1, dia, hora, minuto, segundo) : Date.UTC(ano, mes - 1, dia));
}

function documento(valor: string) {
  const limpo = valor.replace(/[^0-9A-Za-z]/g, "");
  if (limpo.length === 14) return limpo.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  if (limpo.length === 11) return limpo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return valor;
}

const numeroOuTexto = (valor: string) => (/^\d{1,15}$/.test(valor) ? Number(valor) : valor);
const campo = (linha: NoteRow | ProductRow, ...chaves: string[]) => numberValue(rowField(linha, ...chaves));
const imposto = (linha: ProductRow, grupo: string, ...campos: string[]) => numberValue(rowFieldBySuffix(linha, `imposto.${grupo}.`, ...campos));
const arredondar = (valor: number) => Math.round((valor + Number.EPSILON) * 100) / 100;
const somar = <T,>(lista: T[], valor: (item: T) => number) => arredondar(lista.reduce((total, item) => total + valor(item), 0));
const totalNota = (nota: NoteRow, tributo: string) => campo(nota, `total.ICMSTot.${tributo}`);

function agrupar<T>(lista: T[], chave: (item: T) => string) {
  const grupos = new Map<string, T[]>();
  lista.forEach((item) => {
    const nome = chave(item);
    const atual = grupos.get(nome);
    if (atual) atual.push(item);
    else grupos.set(nome, [item]);
  });
  return Array.from(grupos.values());
}

function pagamentos(nota: NoteRow) {
  const lista: Array<{ forma: string; valor: number }> = [];
  nota.rawFields.forEach(({ key, value }) => {
    if (key === "pag.detPag.tPag") lista.push({ forma: formasPagamento[value] ?? `Código ${value}`, valor: 0 });
    if (key === "pag.detPag.vPag" && lista.length) lista[lista.length - 1].valor = numberValue(value);
  });
  // O troco volta para o cliente: sem isso o dinheiro recebido fica maior que a venda.
  const troco = campo(nota, "pag.vTroco");
  const dinheiro = lista.find((item) => item.forma === "Dinheiro") ?? lista[0];
  if (troco && dinheiro) dinheiro.valor = arredondar(dinheiro.valor - troco);
  return lista;
}

/** Valor do item dentro do total da nota. */
function totalItem(item: ProductRow) {
  if (rowField(item, "produto.indTot") === "0") return 0;
  return arredondar(
    item.valorProduto - item.desconto + campo(item, "produto.vFrete") + campo(item, "produto.vSeg") + campo(item, "produto.vOutro") +
      imposto(item, "ICMS", "vICMSST") + imposto(item, "ICMS", "vFCPST") + imposto(item, "IPI", "vIPI") + imposto(item, "II", "vII"),
  );
}

const vazia = (valor: Valor) => valor === null || valor === undefined || valor === "" || valor === 0;

function abaTabela<T>(nome: string, titulo: string, subtitulo: string, todas: Coluna<T>[], linhas: T[], opcoes: { fixas?: number; cor?: string } = {}): Aba {
  const colunas = todas.filter((item) => !item.opcional || linhas.some((linha) => !vazia(item.valor(linha))));
  const ultima = linhas.length + 4;
  const totais: Celula[] = colunas.map((item, i) => {
    if (!item.soma) return { valor: i === 0 && colunas.some((c) => c.soma) ? "Total do filtro" : null, estilo: "totalTexto" };
    const letra = coluna(i);
    const soma = linhas.reduce((total, linha) => total + (Number(item.valor(linha)) || 0), 0);
    return {
      valor: Math.round(soma * 1e6) / 1e6,
      estilo: item.estilo === "inteiro" ? "totalInteiro" : item.estilo === "quantidade" ? "totalQuantidade" : "totalMoeda",
      formula: linhas.length ? `SUBTOTAL(109,${letra}5:${letra}${ultima})` : undefined,
    };
  });
  return {
    nome,
    cor: opcoes.cor,
    larguras: colunas.map((item) => item.largura),
    fixar: { linhas: 4, colunas: opcoes.fixas ?? 1 },
    tabela: { cabecalho: 4, colunas: colunas.map((item) => item.titulo) },
    barras: linhas.length ? colunas.flatMap((item, i) => (item.barras ? [`${coluna(i)}5:${coluna(i)}${ultima}`] : [])) : [],
    linhas: [
      { celulas: [{ valor: titulo, estilo: "titulo" }], altura: 24 },
      { celulas: [{ valor: subtitulo, estilo: "subtitulo" }] },
      { celulas: totais, altura: 20 },
      { celulas: colunas.map((item) => ({ valor: item.titulo, estilo: "cabecalho" as const })), altura: 32 },
      ...linhas.map((linha) => ({ celulas: colunas.map((item) => ({ valor: item.valor(linha), estilo: item.estilo ?? ("texto" as const) })) })),
    ],
  };
}

const moeda = <T,>(titulo: string, valor: (linha: T) => Valor, extra: Partial<Coluna<T>> = {}): Coluna<T> => ({ titulo, largura: 14, estilo: "moeda", soma: true, valor, ...extra });
const tributo = <T,>(titulo: string, valor: (linha: T) => Valor): Coluna<T> => moeda(titulo, valor, { opcional: true, largura: 13 });
const taxa = <T,>(titulo: string, valor: (linha: T) => number): Coluna<T> => ({ titulo, largura: 10, estilo: "percentual", opcional: true, valor: (linha) => valor(linha) / 100 });

const identificacao = <T extends NoteRow | ProductRow>(): Coluna<T>[] => [
  { titulo: "Número", largura: 13, estilo: "centro", valor: (n) => numeroOuTexto(n.numero) },
  { titulo: "Série", largura: 8, estilo: "centro", valor: (n) => numeroOuTexto(n.serie), opcional: true },
  { titulo: "Emissão", largura: 17, estilo: "dataHora", valor: (n) => dataXml(n.emissao) ?? n.emissao },
];

const colunaOperacao = <T extends NoteRow | ProductRow>(tipo: SelectedDocumentType): Coluna<T>[] =>
  tipo === "nfce" ? [] : [{ titulo: "Operação", largura: 11, estilo: "centro", valor: (n) => operationLabel(n.operationDirection) }];

const partes = <T extends NoteRow | ProductRow>(tipo: SelectedDocumentType): Coluna<T>[] => [
  { titulo: tipo === "nfse" ? "CNPJ do prestador" : "CNPJ do emitente", largura: 20, valor: (n) => documento(n.cnpj) },
  { titulo: tipo === "nfse" ? "Prestador" : "Emitente", largura: 34, valor: (n) => n.emitente },
  { titulo: tipo === "nfse" ? "CNPJ ou CPF do tomador" : "CNPJ ou CPF do destinatário", largura: 20, valor: (n) => documento(n.counterpartyCnpj), opcional: true },
  { titulo: tipo === "nfse" ? "Tomador" : "Destinatário", largura: 34, valor: (n) => n.counterpartyName, opcional: true },
];

const origemDados = <T extends NoteRow | ProductRow>(): Coluna<T>[] => [
  { titulo: "Chave de acesso", largura: 48, valor: (n) => n.chave },
  { titulo: "Arquivo", largura: 40, valor: (n) => n.origem },
];

function colunasNotas(tipo: SelectedDocumentType): Coluna<NoteRow>[] {
  return [
    ...identificacao<NoteRow>(),
    ...colunaOperacao<NoteRow>(tipo),
    { titulo: "Situação", largura: 14, estilo: "centro", valor: (n) => statusLabels[n.status] },
    ...partes<NoteRow>(tipo),
    { titulo: "Natureza da operação", largura: 28, valor: (n) => rowField(n, "ide.natOp"), opcional: true },
    { titulo: "Itens", largura: 8, estilo: "inteiro", soma: true, valor: (n) => n.itens },
    moeda("Produtos", (n) => n.valorProdutos),
    moeda("Desconto", (n) => n.descontos, { opcional: true }),
    moeda("Frete", (n) => totalNota(n, "vFrete"), { opcional: true }),
    moeda("Seguro", (n) => totalNota(n, "vSeg"), { opcional: true }),
    moeda("Outras despesas", (n) => totalNota(n, "vOutro"), { opcional: true }),
    moeda("Valor da nota", (n) => n.valorNota, { largura: 16 }),
    ...tributosNota.map(({ titulo, valor }) => tributo<NoteRow>(titulo, valor)),
    { titulo: "Pagamento", largura: 26, valor: (n) => Array.from(new Set(pagamentos(n).map((item) => item.forma))).join(" + "), opcional: true },
    { titulo: "Protocolo", largura: 19, valor: (n) => n.protocolo, opcional: true },
    ...origemDados<NoteRow>(),
  ];
}

const tributosNota: Array<{ titulo: string; valor: (nota: NoteRow) => number }> = [
  { titulo: "Base ICMS", valor: (n) => totalNota(n, "vBC") },
  { titulo: "ICMS", valor: (n) => totalNota(n, "vICMS") },
  { titulo: "ICMS ST", valor: (n) => totalNota(n, "vST") },
  { titulo: "FCP", valor: (n) => totalNota(n, "vFCP") + totalNota(n, "vFCPST") },
  { titulo: "DIFAL destino", valor: (n) => totalNota(n, "vICMSUFDest") },
  { titulo: "IPI", valor: (n) => totalNota(n, "vIPI") },
  { titulo: "PIS", valor: (n) => totalNota(n, "vPIS") },
  { titulo: "COFINS", valor: (n) => totalNota(n, "vCOFINS") },
  { titulo: "CBS", valor: (n) => campo(n, "total.IBSCBSTot.gCBS.vCBS") },
  { titulo: "IBS", valor: (n) => campo(n, "total.IBSCBSTot.gIBS.vIBS") },
  { titulo: "Imposto Seletivo", valor: (n) => campo(n, "total.ISTot.vIS") },
  { titulo: "Tributos aproximados", valor: (n) => totalNota(n, "vTotTrib") },
];

const tributosItem: Array<{ titulo: string; valor: (item: ProductRow) => number }> = [
  { titulo: "Base ICMS", valor: (i) => imposto(i, "ICMS", "vBC") },
  { titulo: "ICMS", valor: (i) => imposto(i, "ICMS", "vICMS") },
  { titulo: "ICMS ST", valor: (i) => imposto(i, "ICMS", "vICMSST") },
  { titulo: "IPI", valor: (i) => imposto(i, "IPI", "vIPI") },
  { titulo: "PIS", valor: (i) => imposto(i, "PIS", "vPIS") },
  { titulo: "COFINS", valor: (i) => imposto(i, "COFINS", "vCOFINS") },
  { titulo: "Base CBS e IBS", valor: (i) => campo(i, "imposto.IBSCBS.gIBSCBS.vBC") },
  { titulo: "CBS", valor: (i) => campo(i, "imposto.IBSCBS.gIBSCBS.gCBS.vCBS") },
  { titulo: "IBS", valor: (i) => campo(i, "imposto.IBSCBS.gIBSCBS.vIBS") || campo(i, "imposto.IBSCBS.gIBSCBS.gIBSUF.vIBSUF") + campo(i, "imposto.IBSCBS.gIBSCBS.gIBSMun.vIBSMun") },
  { titulo: "Imposto Seletivo", valor: (i) => campo(i, "imposto.IS.vIS") },
];

const cstIcms = (item: ProductRow) => `${rowFieldBySuffix(item, "imposto.ICMS.", "orig")}${rowFieldBySuffix(item, "imposto.ICMS.", "CST", "CSOSN")}`;
const gtin = (item: ProductRow) => (/^\d+$/.test(item.ean) ? item.ean : "");

function colunasItens(tipo: SelectedDocumentType): Coluna<ProductRow>[] {
  const porTitulo = new Map(tributosItem.map((item) => [item.titulo, item.valor]));
  const t = (titulo: string) => tributo<ProductRow>(titulo, porTitulo.get(titulo)!);
  const texto = (titulo: string, largura: number, valor: (item: ProductRow) => Valor): Coluna<ProductRow> => ({ titulo, largura, estilo: "centro", valor, opcional: true });
  return [
    ...identificacao<ProductRow>(),
    ...colunaOperacao<ProductRow>(tipo),
    { titulo: "Situação", largura: 14, estilo: "centro", valor: (i) => statusLabels[i.status] },
    { titulo: "Item", largura: 7, estilo: "centro", valor: (i) => numeroOuTexto(i.itemNumero) },
    { titulo: "Código", largura: 15, valor: (i) => i.codigo },
    { titulo: "Descrição", largura: 44, valor: (i) => i.descricao },
    texto("NCM", 11, (i) => i.ncm),
    texto("CEST", 10, (i) => i.cest),
    texto("CFOP", 8, (i) => i.cfop),
    { titulo: "Unidade", largura: 9, estilo: "centro", valor: (i) => i.unidade },
    { titulo: "Quantidade", largura: 12, estilo: "quantidade", soma: true, valor: (i) => i.quantidade },
    { titulo: "Valor unitário", largura: 13, estilo: "unitario", valor: (i) => i.valorUnitario },
    moeda("Produtos", (i) => i.valorProduto),
    moeda("Desconto", (i) => i.desconto, { opcional: true }),
    moeda("Frete, seguro e outras", (i) => campo(i, "produto.vFrete") + campo(i, "produto.vSeg") + campo(i, "produto.vOutro"), { opcional: true }),
    moeda("Total do item", totalItem, { largura: 15 }),
    texto("CST ou CSOSN ICMS", 11, cstIcms),
    t("Base ICMS"),
    taxa("% ICMS", (i) => imposto(i, "ICMS", "pICMS")),
    t("ICMS"),
    t("ICMS ST"),
    taxa("% IPI", (i) => imposto(i, "IPI", "pIPI")),
    t("IPI"),
    texto("CST PIS", 8, (i) => rowFieldBySuffix(i, "imposto.PIS.", "CST")),
    t("PIS"),
    texto("CST COFINS", 10, (i) => rowFieldBySuffix(i, "imposto.COFINS.", "CST")),
    t("COFINS"),
    texto("CST CBS e IBS", 10, (i) => rowField(i, "imposto.IBSCBS.CST")),
    texto("Classificação tributária", 14, (i) => rowField(i, "imposto.IBSCBS.cClassTrib")),
    t("Base CBS e IBS"),
    taxa("% CBS", (i) => campo(i, "imposto.IBSCBS.gIBSCBS.gCBS.pCBS")),
    t("CBS"),
    t("IBS"),
    t("Imposto Seletivo"),
    texto("GTIN", 16, gtin),
    ...partes<ProductRow>(tipo),
    ...origemDados<ProductRow>(),
  ];
}

type GrupoProduto = { itens: ProductRow[]; total: number; quantidade: number; acumulado: number; participacao: number };

/** Curva ABC: A ate 80% do valor, B ate 95%, C o restante. */
function abaProdutos(tipo: SelectedDocumentType, itens: ProductRow[], titulo: string) {
  const grupos: GrupoProduto[] = agrupar(itens, (i) => [i.operationDirection, i.codigo, i.descricao, i.unidade].join("|"))
    .map((lista) => ({ itens: lista, total: somar(lista, totalItem), quantidade: lista.reduce((t, i) => t + i.quantidade, 0), acumulado: 0, participacao: 0 }))
    .sort((a, b) => a.itens[0].operationDirection.localeCompare(b.itens[0].operationDirection) * -1 || b.total - a.total);
  const totais = new Map<string, number>();
  grupos.forEach((g) => totais.set(g.itens[0].operationDirection, (totais.get(g.itens[0].operationDirection) ?? 0) + g.total));
  const correndo = new Map<string, number>();
  grupos.forEach((g) => {
    const operacao = g.itens[0].operationDirection;
    const total = totais.get(operacao) || 1;
    g.participacao = g.total / total;
    g.acumulado = (correndo.get(operacao) ?? 0) + g.participacao;
    correndo.set(operacao, g.acumulado);
  });
  const precos = (g: GrupoProduto) => g.itens.map((i) => i.valorUnitario);
  return abaTabela<GrupoProduto>("Produtos", "Ranking de produtos", `${titulo} Classe A: os que somam 80% do valor; B: até 95%; C: os demais.`, [
    { titulo: "Código", largura: 15, valor: (g) => g.itens[0].codigo },
    { titulo: "Descrição", largura: 46, valor: (g) => g.itens[0].descricao },
    ...(tipo === "nfce" ? [] : [{ titulo: "Operação", largura: 11, estilo: "centro" as const, valor: (g: GrupoProduto) => operationLabel(g.itens[0].operationDirection) }]),
    { titulo: "NCM", largura: 11, estilo: "centro", valor: (g) => g.itens[0].ncm, opcional: true },
    { titulo: "Notas", largura: 9, estilo: "inteiro", valor: (g) => new Set(g.itens.map((i) => i.chave)).size },
    { titulo: "Unidade", largura: 9, estilo: "centro", valor: (g) => g.itens[0].unidade },
    { titulo: "Quantidade", largura: 12, estilo: "quantidade", soma: true, valor: (g) => Math.round(g.quantidade * 1e4) / 1e4 },
    { titulo: "Menor preço", largura: 12, estilo: "moeda", valor: (g) => precos(g).reduce((a, b) => Math.min(a, b)) },
    { titulo: "Maior preço", largura: 12, estilo: "moeda", valor: (g) => precos(g).reduce((a, b) => Math.max(a, b)) },
    moeda("Total", (g) => g.total, { largura: 18, barras: true }),
    { titulo: "Participação", largura: 12, estilo: "percentual", valor: (g) => Math.round(g.participacao * 1e6) / 1e6 },
    { titulo: "Classe", largura: 8, estilo: "centro", valor: (g) => (g.acumulado - g.participacao < 0.8 ? "A" : g.acumulado - g.participacao < 0.95 ? "B" : "C") },
  ], grupos, { fixas: 2 });
}

function abaFiscal(tipo: SelectedDocumentType, itens: ProductRow[]) {
  const grupos = agrupar(itens, (i) => [operationLabel(i.operationDirection), i.cfop, cstIcms(i), imposto(i, "ICMS", "pICMS")].join("|"))
    .sort((a, b) => a[0].cfop.localeCompare(b[0].cfop) || cstIcms(a[0]).localeCompare(cstIcms(b[0])));
  return abaTabela<ProductRow[]>("Impostos por CFOP", "Impostos por CFOP, CST e alíquota", "Confira com a apuração e a escrituração fiscal. Canceladas não entram.", [
    { titulo: "CFOP", largura: 15, estilo: "centro", valor: (g) => g[0].cfop },
    { titulo: "Descrição", largura: 52, valor: (g) => descricaoCfop(g[0].cfop) },
    ...(tipo === "nfce" ? [] : [{ titulo: "Operação", largura: 11, estilo: "centro" as const, valor: (g: ProductRow[]) => operationLabel(g[0].operationDirection) }]),
    { titulo: "CST ou CSOSN", largura: 11, estilo: "centro", valor: (g) => cstIcms(g[0]) },
    taxa("% ICMS", (g) => imposto(g[0], "ICMS", "pICMS")),
    { titulo: "Notas", largura: 9, estilo: "inteiro", valor: (g) => new Set(g.map((i) => i.chave)).size },
    { titulo: "Itens", largura: 9, estilo: "inteiro", soma: true, valor: (g) => g.length },
    moeda("Produtos", (g) => somar(g, (i) => i.valorProduto), { largura: 15 }),
    moeda("Desconto", (g) => somar(g, (i) => i.desconto), { opcional: true }),
    moeda("Total dos itens", (g) => somar(g, totalItem), { largura: 15 }),
    ...tributosItem.map(({ titulo, valor }) => tributo<ProductRow[]>(titulo, (g) => somar(g, valor))),
  ], grupos);
}

/** Cliente nas saidas e fornecedor nas entradas. */
function outraParte(nota: NoteRow) {
  const entrada = nota.operationDirection === "entrada";
  // NF-e de entrada emitida pela propria empresa traz o fornecedor no campo de destinatario.
  const emitidaPelaEmpresa = entrada && rowField(nota, "ide.tpNF") === "0";
  const usarEmitente = entrada && !emitidaPelaEmpresa;
  return {
    id: usarEmitente ? nota.cnpj : nota.counterpartyCnpj,
    nome: (usarEmitente ? nota.emitente : nota.counterpartyName) || "Não identificado",
    uf: usarEmitente ? nota.uf : rowField(nota, "dest.enderDest.UF"),
  };
}

function abaParticipantes(tipo: SelectedDocumentType, notas: NoteRow[]) {
  const grupos = agrupar(notas, (n) => `${n.operationDirection}|${outraParte(n).id || outraParte(n).nome}`).sort((a, b) => somar(b, (n) => n.valorNota) - somar(a, (n) => n.valorNota));
  const servico = tipo === "nfse";
  return abaTabela<NoteRow[]>(servico ? "Tomadores e prestadores" : "Clientes e fornecedores", servico ? "Tomadores e prestadores" : "Clientes e fornecedores", "Do maior valor para o menor. Canceladas não entram.", [
    { titulo: "Nome", largura: 44, valor: (g) => outraParte(g[0]).nome },
    { titulo: "CNPJ ou CPF", largura: 20, valor: (g) => documento(outraParte(g[0]).id) },
    { titulo: "UF", largura: 7, estilo: "centro", valor: (g) => outraParte(g[0]).uf, opcional: true },
    { titulo: "Operação", largura: 11, estilo: "centro", valor: (g) => operationLabel(g[0].operationDirection) },
    { titulo: "Notas", largura: 9, estilo: "inteiro", soma: true, valor: (g) => g.length },
    moeda("Valor das notas", (g) => somar(g, (n) => n.valorNota), { largura: 20, barras: true }),
    { titulo: "Primeira nota", largura: 13, estilo: "data", valor: (g) => dataXml(g.map((n) => n.emissao).sort()[0], false) },
    { titulo: "Última nota", largura: 13, estilo: "data", valor: (g) => dataXml(g.map((n) => n.emissao).sort().at(-1) ?? "", false) },
  ], grupos);
}

/** Procura a tag em qualquer lugar da NFS-e: o caminho muda entre ABRASF e Nacional. */
const servico = (nota: NoteRow, ...tags: string[]) => rowFieldBySuffix(nota, "nfse.", ...tags);
const valorServico = (nota: NoteRow, ...tags: string[]) => numberValue(servico(nota, ...tags));

function issRetido(nota: NoteRow) {
  const nacional = servico(nota, "tpRetISSQN");
  if (nacional) return nacional === "1" ? "Não" : "Sim";
  const abrasf = servico(nota, "IssRetido");
  return abrasf ? (abrasf === "1" ? "Sim" : "Não") : "";
}

function aliquotaIss(nota: NoteRow) {
  const valor = valorServico(nota, "pAliqAplic", "pAliq", "Aliquota");
  // No ABRASF algumas prefeituras gravam 0.05 e outras 5.
  return valor > 0 && valor < 0.2 ? valor * 100 : valor;
}

const colunasServicos: Coluna<NoteRow>[] = [
  ...identificacao<NoteRow>(),
  { titulo: "Competência", largura: 13, estilo: "data", valor: (n) => dataXml(servico(n, "dCompet", "Competencia"), false), opcional: true },
  ...colunaOperacao<NoteRow>("nfse"),
  { titulo: "Situação", largura: 14, estilo: "centro", valor: (n) => statusLabels[n.status] },
  ...partes<NoteRow>("nfse"),
  { titulo: "Código do serviço", largura: 16, estilo: "centro", valor: (n) => rowField(n, "nfse.servico.item", "nfse.servico.codigo").split(" | ")[0], opcional: true },
  { titulo: "Descrição do serviço", largura: 60, valor: (n) => servico(n, "Discriminacao", "xDescServ") || rowField(n, "nfse.servico.tipo") },
  moeda("Valor do serviço", (n) => n.valorProdutos, { largura: 16 }),
  moeda("Descontos", (n) => n.descontos, { opcional: true }),
  moeda("Deduções da base", (n) => campo(n, "nfse.servico.deducoes"), { opcional: true }),
  tributo("Base do ISS", (n) => valorServico(n, "BaseCalculo", "vBC")),
  taxa("% ISS", aliquotaIss),
  tributo("ISS", (n) => valorServico(n, "ValorIss", "vISSQN")),
  { titulo: "ISS retido", largura: 9, estilo: "centro", valor: issRetido, opcional: true },
  tributo("PIS", (n) => valorServico(n, "ValorPis", "vPis")),
  tributo("COFINS", (n) => valorServico(n, "ValorCofins", "vCofins")),
  tributo("INSS retido", (n) => valorServico(n, "ValorInss", "vRetCP")),
  tributo("IR retido", (n) => valorServico(n, "ValorIr", "vRetIRRF")),
  tributo("CSLL retida", (n) => valorServico(n, "ValorCsll", "vRetCSLL")),
  tributo("CBS", (n) => valorServico(n, "gCBS.vCBS", "vCBS")),
  tributo("IBS", (n) => valorServico(n, "gIBS.vIBSTot", "vIBSTot", "vIBS")),
  moeda("Valor líquido", (n) => n.valorNota, { largura: 16 }),
  { titulo: "Código de verificação", largura: 20, valor: (n) => n.protocolo, opcional: true },
  ...origemDados<NoteRow>(),
];

function abaDadosCompletos(dados: DadosPlanilha): Aba {
  const subtitulo = "Todos os campos do XML, incluindo notas canceladas. Serve de consulta e para importar em outros sistemas.";
  const nome = "Dados completos";
  if (dados.tipo === "nfse") {
    const tags = Array.from(new Set(dados.notas.flatMap((n) => n.rawFields.map((f) => f.key)))).filter((chave) => chave.startsWith("nfse.") && !chave.startsWith("nfse.servico."));
    return abaTabela<NoteRow>(nome, nome, subtitulo, [
      { titulo: "arquivo", largura: 32, valor: (n) => n.origem },
      { titulo: "padrao", largura: 15, valor: (n) => documentKindLabels[n.documentKind] },
      { titulo: "status", largura: 12, valor: (n) => statusLabels[n.status] },
      { titulo: "operacao", largura: 11, valor: (n) => operationLabel(n.operationDirection) },
      ...tags.map((tag) => ({ titulo: tag, largura: 20, valor: (n: NoteRow) => rowField(n, tag) })),
    ], dados.notas, { cor: "FF94A3B8" });
  }
  const montar = <T extends NoteRow | ProductRow>(definicoes: Array<{ header: string; value: (linha: T) => string | number }>, linhas: T[]) =>
    abaTabela<T>(nome, nome, subtitulo, definicoes.map(({ header, value }) => {
      const numerica = /Valor|Qtde|_v[A-Z]|_p[A-Z]/.test(header);
      const data = header === "Data/Hora Emissao";
      return {
        titulo: header,
        largura: Math.min(Math.max(header.length + 2, header.includes("Descricao") || header.includes("_Nome") ? 36 : 12), 44),
        estilo: data ? "dataHora" : /Qtde/.test(header) ? "quantidade" : /Unidade (Comercial|Tributavel)/.test(header) && numerica ? "unitario" : numerica ? "moeda" : "texto",
        valor: (linha: T) => {
          const valor = value(linha);
          if (data) return dataXml(String(valor)) ?? valor;
          // Mais de um pagamento na nota vem como "10.00 | 5.00" e continua como texto.
          return numerica && typeof valor === "string" && /^-?\d+(\.\d+)?$/.test(valor) ? Number(valor) : valor;
        },
      } satisfies Coluna<T>;
    }), linhas, { cor: "FF94A3B8" });
  return dados.modelo === "produtos" ? montar<ProductRow>(productColumns, dados.produtos) : montar<NoteRow>(noteColumns, dados.notas);
}

/** Referencia a uma coluna da aba de notas, para o resumo recalcular quando a aba for editada. */
function intervalo(aba: Aba, titulo: string) {
  const indice = aba.tabela!.colunas.indexOf(titulo);
  return indice < 0 || aba.linhas.length < 5 ? "" : `'${aba.nome}'!$${coluna(indice)}$5:$${coluna(indice)}$${aba.linhas.length}`;
}

function abaResumo(dados: DadosPlanilha, validas: NoteRow[], anuladas: NoteRow[], itens: ProductRow[], abaNotas: Aba): Aba {
  const { tipo } = dados;
  const nomeTipo = { nfce: "NFC-e", nfe: "NF-e", nfse: "NFS-e" }[tipo];
  const linhas: Aba["linhas"] = [];
  const mesclas: string[] = [];
  const barras: string[] = [];
  const nova = (celulas: Celula[] = [], altura?: number) => linhas.push({ celulas, altura });
  const secao = (titulo: string, cabecalho: string[]) => {
    nova();
    nova([{ valor: titulo, estilo: "secao" }], 20);
    nova(cabecalho.map((valor) => ({ valor, estilo: "cabecalho" })), 20);
  };

  const datas = validas.map((n) => dataXml(n.emissao, false)).filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime());
  const dia = (data: Date) => data.toLocaleDateString("pt-BR", { timeZone: "UTC" });
  const empresas = Array.from(new Set(validas.map((n) => n.emitente))).filter(Boolean);
  const periodo = datas.length ? `Emissões de ${dia(datas[0])} a ${dia(datas[datas.length - 1])}. ` : "";

  nova([{ valor: `Resumo de ${nomeTipo}`, estilo: "titulo" }], 26);
  nova([{ valor: `${empresas.length === 1 ? `Emitente: ${empresas[0]}. ` : ""}${periodo}Planilha gerada em ${new Date().toLocaleString("pt-BR")} pela Linha Ágil / eepy.`, estilo: "subtitulo" }]);
  nova();

  const total = somar(validas, (n) => n.valorNota);
  const colunaValor = tipo === "nfse" ? "Valor líquido" : "Valor da nota";
  const valores = intervalo(abaNotas, colunaValor);
  const numeros = intervalo(abaNotas, "Número");
  const cartoes: Array<[string, Celula]> = [
    [tipo === "nfse" ? "Valor líquido das notas" : "Valor das notas", { valor: total, estilo: "cartaoMoeda", formula: valores && `SUM(${valores})` }],
    ["Notas válidas", { valor: validas.length, estilo: "cartaoInteiro", formula: numeros && `ROWS(${numeros})` }],
    ["Valor médio por nota", { valor: validas.length ? arredondar(total / validas.length) : 0, estilo: "cartaoMoeda", formula: valores && `SUM(${valores})/ROWS(${valores})` }],
    ["Descontos", { valor: somar(validas, (n) => n.descontos), estilo: "cartaoMoeda" }],
    ["Canceladas ou denegadas", { valor: anuladas.length, estilo: "cartaoInteiro" }],
    ["Valor cancelado", { valor: somar(anuladas, (n) => n.valorNota), estilo: "cartaoMoeda" }],
  ];
  nova(cartoes.map(([rotulo]) => ({ valor: rotulo, estilo: "cartaoRotulo" })), 18);
  nova(cartoes.map(([, celula]) => celula), 30);

  const semProtocolo = validas.filter((n) => n.status === "sem-protocolo").length;
  if (semProtocolo) {
    nova();
    nova([{ valor: `${semProtocolo} ${semProtocolo === 1 ? "nota está" : "notas estão"} sem protocolo de autorização e ${semProtocolo === 1 ? "entrou" : "entraram"} nos totais. Confira a situação na SEFAZ.`, estilo: "alerta" }, ...Array.from({ length: 5 }, (): Celula => ({ valor: null, estilo: "alerta" }))]);
    mesclas.push(`A${linhas.length}:F${linhas.length}`);
  }

  const operacoes = (["saida", "entrada"] as const).filter((op) => validas.some((n) => n.operationDirection === op));
  const colunaOp = intervalo(abaNotas, "Operação");
  const porOperacao = (titulo: string, op: string, valor: number): Celula => {
    const area = intervalo(abaNotas, titulo);
    return { valor, estilo: "moeda", formula: area && colunaOp ? `SUMIFS(${area},${colunaOp},"${op}")` : area ? `SUM(${area})` : undefined };
  };

  if (tipo !== "nfce") {
    secao("Entradas e saídas", ["Operação", "Notas", colunaValor, "Participação"]);
    operacoes.forEach((op) => {
      const grupo = validas.filter((n) => n.operationDirection === op);
      const valor = somar(grupo, (n) => n.valorNota);
      const nome = operationLabel(op);
      nova([{ valor: nome, estilo: "texto" }, { valor: grupo.length, estilo: "inteiro", formula: colunaOp ? `COUNTIFS(${colunaOp},"${nome}")` : undefined }, porOperacao(colunaValor, nome, valor), { valor: total ? valor / total : 0, estilo: "percentual" }]);
    });
  }

  const colunasFiscais = (tipo === "nfse" ? colunasServicos : colunasNotas(tipo)).filter((c) => c.opcional && c.estilo === "moeda" && !["Desconto", "Descontos", "Frete", "Seguro", "Outras despesas", "Deduções da base"].includes(c.titulo));
  const fiscais = colunasFiscais.filter((c) => validas.some((n) => c.valor(n)));
  if (fiscais.length) {
    const lados = tipo === "nfce" || operacoes.length < 2 ? ["Total"] : operacoes.map(operationLabel);
    secao("Tributos informados nas notas", ["Tributo", ...lados]);
    fiscais.forEach((c) => {
      nova([{ valor: c.titulo, estilo: "texto" }, ...lados.map((lado, i): Celula => {
        const grupo = lados.length === 1 ? validas : validas.filter((n) => n.operationDirection === operacoes[i]);
        const valor = somar(grupo, (n) => Number(c.valor(n)) || 0);
        if (lados.length > 1) return porOperacao(c.titulo, lado, valor);
        const area = intervalo(abaNotas, c.titulo);
        return { valor, estilo: "moeda", formula: area && `SUM(${area})` };
      })]);
    });
  }

  const comBarras = (inicio: number, letra: string) => linhas.length >= inicio && barras.push(`${letra}${inicio}:${letra}${linhas.length}`);

  const recebidos = agrupar(validas.flatMap(pagamentos), (p) => p.forma).sort((a, b) => somar(b, (p) => p.valor) - somar(a, (p) => p.valor));
  if (recebidos.length) {
    secao("Formas de pagamento", ["Forma", "Pagamentos", "Valor"]);
    const inicio = linhas.length + 1;
    recebidos.forEach((grupo) => nova([{ valor: grupo[0].forma, estilo: "texto" }, { valor: grupo.length, estilo: "inteiro" }, { valor: somar(grupo, (p) => p.valor), estilo: "moeda" }]));
    comBarras(inicio, "C");
  }

  const meses = new Set(datas.map((d) => `${d.getUTCFullYear()}-${d.getUTCMonth()}`));
  const porMes = meses.size > 2;
  const chaveData = (n: NoteRow) => n.emissao.slice(0, porMes ? 7 : 10);
  const tempo = agrupar(validas.filter((n) => dataXml(n.emissao)), chaveData).sort((a, b) => chaveData(a[0]).localeCompare(chaveData(b[0])));
  if (tempo.length > 1) {
    secao(porMes ? "Por mês" : "Por dia", [porMes ? "Mês" : "Dia", "Notas", colunaValor]);
    const inicio = linhas.length + 1;
    tempo.forEach((grupo) => {
      const data = dataXml(grupo[0].emissao, false)!;
      nova([porMes ? { valor: data.toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }), estilo: "texto" } : { valor: data, estilo: "data" }, { valor: grupo.length, estilo: "inteiro" }, { valor: somar(grupo, (n) => n.valorNota), estilo: "moeda" }]);
    });
    comBarras(inicio, "C");
  }

  if (tipo !== "nfse" && itens.length) {
    operacoes.forEach((op) => {
      const lista = agrupar(itens.filter((i) => i.operationDirection === op), (i) => `${i.codigo}|${i.descricao}`).sort((a, b) => somar(b, totalItem) - somar(a, totalItem)).slice(0, 10);
      if (!lista.length) return;
      secao(tipo === "nfce" ? "10 produtos com maior valor" : `10 produtos com maior valor: ${operationLabel(op).toLowerCase()}s`, ["Produto", "Quantidade", "Valor"]);
      const inicio = linhas.length + 1;
      lista.forEach((grupo) => nova([{ valor: grupo[0].descricao, estilo: "texto" }, { valor: Math.round(grupo.reduce((t, i) => t + i.quantidade, 0) * 1e4) / 1e4, estilo: "quantidade" }, { valor: somar(grupo, totalItem), estilo: "moeda" }]));
      comBarras(inicio, "C");
    });
  }

  return { nome: "Resumo", cor: "FF0E7490", larguras: [44, 22, 24, 22, 24, 22], linhas, mesclas, barras, paisagem: false };
}

export function montarAbas(dados: DadosPlanilha): Aba[] {
  const { tipo, notas, produtos, avisos } = dados;
  const ordem = (a: NoteRow | ProductRow, b: NoteRow | ProductRow) => a.emissao.localeCompare(b.emissao) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true });
  const validas = notas.filter((n) => countsInTotals(n.status)).sort(ordem);
  const anuladas = notas.filter((n) => !countsInTotals(n.status)).sort(ordem);
  const itens = produtos.filter((p) => countsInTotals(p.status)).sort((a, b) => ordem(a, b) || Number(a.itemNumero) - Number(b.itemNumero));
  const dica = "Use as setas do cabeçalho para filtrar: o total acompanha o filtro. Canceladas ficam em aba própria.";

  const abaNotas = abaTabela<NoteRow>("Notas", tipo === "nfse" ? "Notas de serviço" : "Notas", dica, tipo === "nfse" ? colunasServicos : colunasNotas(tipo), validas);
  const abas = [abaResumo(dados, validas, anuladas, itens, abaNotas), abaNotas];
  if (tipo !== "nfse") {
    if (dados.modelo === "produtos") {
      abas.push(abaTabela<ProductRow>("Itens", "Itens das notas", dica, colunasItens(tipo), itens));
      abas.push(abaProdutos(tipo, itens, "Canceladas não entram."));
    }
    abas.push(abaFiscal(tipo, itens));
  }
  if (tipo !== "nfce" && validas.length) abas.push(abaParticipantes(tipo, validas));
  if (anuladas.length) {
    abas.push(abaTabela<NoteRow>("Canceladas", "Notas canceladas ou denegadas", "Não entram nos totais das outras abas.", [
      ...identificacao<NoteRow>(),
      { titulo: "Situação", largura: 14, estilo: "centro", valor: (n) => (n.status === "cancelada" ? "Cancelada" : "Denegada") },
      { titulo: "Motivo", largura: 44, valor: (n) => n.motivo },
      moeda("Valor da nota", (n) => n.valorNota, { largura: 16 }),
      ...partes<NoteRow>(tipo),
      ...origemDados<NoteRow>(),
    ], anuladas, { cor: "FFDC2626" }));
  }
  if (avisos.length) abas.push(abaTabela<string>("Avisos", "Arquivos com aviso", "O que ficou de fora ou precisa de conferência.", [{ titulo: "Aviso", largura: 130, estilo: "quebra", valor: (a) => a }], avisos, { cor: "FFF97316", fixas: 0 }));
  abas.push(abaDadosCompletos(dados));
  return abas;
}

export function gerarPlanilha(dados: DadosPlanilha) {
  return gerarXlsx(montarAbas(dados));
}

