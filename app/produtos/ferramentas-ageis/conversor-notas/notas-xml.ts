/** Leitura dos XMLs de NFC-e, NF-e e NFS-e. As palavras sem acento em textos de busca sao nomes de tags. */
export type NoteStatus = "autorizada" | "cancelada" | "invalida" | "sem-protocolo";

export type DocumentKind = "nfce" | "nfe-entrada" | "nfe-saida" | "nfe" | "nfse-abrasf" | "nfse-nacional" | "evento" | "desconhecido";

export type SelectedDocumentType = "nfce" | "nfe" | "nfse";

export type OperationDirection = "entrada" | "saida" | "nao-classificada";

export type RawField = {
  key: string;
  value: string;
};

export type ProductRow = {
  chave: string;
  numero: string;
  serie: string;
  emissao: string;
  emitente: string;
  cnpj: string;
  status: NoteStatus;
  documentKind: DocumentKind;
  operationDirection: OperationDirection;
  counterpartyName: string;
  counterpartyCnpj: string;
  itemNumero: string;
  codigo: string;
  ean: string;
  descricao: string;
  ncm: string;
  cest: string;
  cfop: string;
  unidade: string;
  quantidade: number;
  valorUnitario: number;
  valorProduto: number;
  desconto: number;
  totalLiquido: number;
  origem: string;
  rawFields: RawField[];
};

export type NoteRow = {
  chave: string;
  numero: string;
  serie: string;
  modelo: string;
  emissao: string;
  municipio: string;
  uf: string;
  emitente: string;
  fantasia: string;
  cnpj: string;
  status: NoteStatus;
  documentKind: DocumentKind;
  operationDirection: OperationDirection;
  counterpartyName: string;
  counterpartyCnpj: string;
  motivo: string;
  protocolo: string;
  itens: number;
  valorProdutos: number;
  descontos: number;
  valorNota: number;
  origem: string;
  rawFields: RawField[];
};

export type ParsedResult = {
  notes: NoteRow[];
  products: ProductRow[];
  invalidFiles: string[];
  warnings: string[];
};

export const statusLabels: Record<NoteStatus, string> = {
  autorizada: "Autorizada",
  cancelada: "Cancelada",
  invalida: "Inválida",
  "sem-protocolo": "Sem protocolo",
};

export const selectedDocumentTypeLabels: Record<SelectedDocumentType, string> = {
  nfce: "NFC-e",
  nfe: "NF-e",
  nfse: "NFS-e",
};

export const documentKindLabels: Record<DocumentKind, string> = {
  nfce: "NFC-e",
  "nfe-entrada": "NF-e Entrada",
  "nfe-saida": "NF-e Saída",
  nfe: "NF-e",
  "nfse-abrasf": "NFS-e ABRASF",
  "nfse-nacional": "NFS-e Nacional",
  evento: "Evento",
  desconhecido: "Desconhecido",
};

export function numberValue(value: string | null | undefined) {
  if (!value) {
    return 0;
  }

  return Number(value.replace(",", ".")) || 0;
}

function clean(value: string | null | undefined) {
  return value?.trim() ?? "";
}

function localElements(root: Element | Document, name: string) {
  return Array.from(root.getElementsByTagName("*")).filter(
    (element) => element.localName === name,
  );
}

function firstText(root: Element | Document, name: string) {
  return clean(localElements(root, name)[0]?.textContent);
}

function childText(root: Element, name: string) {
  return clean(
    Array.from(root.children).find((element) => element.localName === name)
      ?.textContent,
  );
}

function node(root: Element | Document, name: string) {
  return localElements(root, name)[0];
}

function collectLeafFields(root: Element | Document | undefined, prefix = ""): RawField[] {
  if (!root) return [];
  const element = root instanceof Document ? root.documentElement : root;
  const fields: RawField[] = [];

  function walk(current: Element, path: string) {
    const currentPath = path || current.localName;
    const children = Array.from(current.children);
    if (!children.length) {
      const value = clean(current.textContent);
      if (value) fields.push({ key: currentPath, value });
      return;
    }
    children.forEach((child) => walk(child, `${currentPath}.${child.localName}`));
  }

  walk(element, prefix || element.localName);
  return fields;
}

function fieldsToRecord(fields: RawField[]) {
  return fields.reduce<Record<string, string>>((record, field) => {
    record[field.key] = record[field.key] ? `${record[field.key]} | ${field.value}` : field.value;
    return record;
  }, {});
}

function attributeFields(element: Element | undefined, prefix: string, names: string[]): RawField[] {
  if (!element) return [];
  return names
    .map((name) => ({ key: `${prefix}.${name}`, value: element.getAttribute(name) ?? "" }))
    .filter((field) => field.value);
}

function noteStatus(cStat: string, reason: string): NoteStatus {
  if (["101", "151", "155"].includes(cStat) || reason.toLowerCase().includes("cancel")) return "cancelada";
  if (["100", "150"].includes(cStat)) return "autorizada";
  // Uso denegado: a nota existe, mas nao vale.
  if (["110", "205", "301", "302", "303"].includes(cStat)) return "invalida";
  return "sem-protocolo";
}

function firstAvailableText(root: Element | Document | undefined, names: string[]) {
  if (!root) return "";
  for (const name of names) {
    const value = firstText(root, name);
    if (value) return value;
  }
  return "";
}

function serviceStatus(root: Element | Document): NoteStatus {
  const cancelText = ["CancelamentoNfse", "PedidoCancelamento", "InfPedidoCancelamento", "Cancelamento", "infPedReg", "pedRegEvento"].some((name) => localElements(root, name).length > 0);
  const statusText = firstAvailableText(root, ["Status", "cStat", "situacao", "Situacao"]);
  const reason = firstAvailableText(root, ["xMotivo", "Motivo", "DescricaoEvento", "descEvento"]).toLowerCase();

  if (cancelText || ["2", "101", "135", "151", "155"].includes(statusText) || reason.includes("cancel")) return "cancelada";
  if (["100", "150"].includes(statusText)) return "autorizada";
  return "autorizada";
}

function classifyNfeDocument(modelo: string, tipoOperacao: string): DocumentKind {
  if (modelo === "65") return "nfce";
  if (modelo === "55" && tipoOperacao === "0") return "nfe-entrada";
  if (modelo === "55" && tipoOperacao === "1") return "nfe-saida";
  if (modelo === "55") return "nfe";
  return "desconhecido";
}

function firstElement(root: Element | Document | undefined, names: string[]) {
  if (!root) return undefined;
  for (const name of names) {
    const found = node(root, name);
    if (found) return found;
  }
  return undefined;
}

function idText(root: Element | undefined) {
  const idRoot = firstElement(root, ["CpfCnpj", "CPFCNPJ", "cpfCnpj"]) ?? root;
  return firstAvailableText(idRoot, ["Cnpj", "CNPJ", "Cpf", "CPF", "cNPJ", "cCpf"]);
}

function serviceValue(values: Element | undefined, names: string[]) {
  return numberValue(firstAvailableText(values, names));
}

function parseServiceRoot(root: Element, sourceName: string, documentKind: DocumentKind, index: number): { note: NoteRow; product?: ProductRow } | null {
  const info = root.localName === "infNFSe" ? root : firstElement(root, ["InfNfse", "infNFSe", "infDPS", "Nfse", "NFSe"]) ?? root;
  const service = firstElement(root, ["Servico", "serv", "Serv", "servico"]) ?? info;
  const values = firstElement(service, ["Valores", "valores", "vServPrest", "ValoresNfse"]) ?? firstElement(root, ["Valores", "valores", "vServPrest", "ValoresNfse"]) ?? service;
  const emit = firstElement(root, ["emit"]);
  const provider = firstElement(root, ["PrestadorServico", "Prestador", "IdentificacaoPrestador", "prest"]) ?? emit;
  const providerIdRoot = firstElement(provider, ["IdentificacaoPrestador", "CpfCnpj", "CPFCNPJ", "prest"]) ?? provider;
  const providerIdentity = emit ?? provider;
  const providerAddress = firstElement(providerIdentity, ["Endereco", "ender", "enderNac", "end", "endereco"]) ?? firstElement(provider, ["Endereco", "ender", "enderNac", "end", "endereco"]) ?? providerIdentity;
  const taker = firstElement(root, ["TomadorServico", "Tomador", "IdentificacaoTomador", "toma", "dest"]);
  const takerIdRoot = firstElement(taker, ["IdentificacaoTomador", "CpfCnpj", "CPFCNPJ", "toma", "dest"]) ?? taker;

  const numero = firstAvailableText(info, ["Numero", "nNFSe", "nNFS-e", "nDPS", "NumeroNfse", "nNFSeSubst"]);
  const codigoVerificacao = firstAvailableText(info, ["CodigoVerificacao", "cVerif", "codVerificacao"]);
  // Na NFS-e Nacional o valor do servico fica na DPS; o grupo "valores" da nota so traz o liquido.
  const valorServico = serviceValue(root, ["ValorServicos", "ValorServico", "vServ"]) || serviceValue(values, ["vLiq", "ValorLiquidoNfse", "vBC"]);
  const descontoCondicionado = serviceValue(root, ["DescontoCondicionado", "ValorDescontoCondicionado", "vDescCond", "ValorDesconto", "vDesc"]);
  const descontoIncondicionado = serviceValue(root, ["DescontoIncondicionado", "ValorDescontoIncondicionado", "vDescIncond"]);
  const deducoes = serviceValue(root, ["ValorDeducoes", "vDed", "vDR", "vDedRedBC"]);
  // Deducao so reduz a base do ISS; nao e desconto para o cliente.
  const descontos = descontoCondicionado + descontoIncondicionado;
  const valorLiquido = serviceValue(root, ["ValorLiquidoNfse", "vLiq", "vLiqNfse"]);
  const emitente = firstAvailableText(providerIdentity, ["RazaoSocial", "xNome", "Nome", "NomeFantasia", "xFant"]) || firstAvailableText(info, ["xNome", "Nome"]);
  const fantasia = firstAvailableText(providerIdentity, ["NomeFantasia", "xFant"]);
  const cnpj = idText(providerIdRoot) || idText(emit);
  const takerName = firstAvailableText(taker, ["RazaoSocial", "xNome", "Nome", "NomeFantasia", "xFant"]);
  const takerCnpj = idText(takerIdRoot);
  const municipio = firstAvailableText(providerAddress, ["Municipio", "xMun", "CodigoMunicipio", "cMun", "cLocEmi", "cLocPrestacao"]);
  const uf = firstAvailableText(providerAddress, ["Uf", "UF", "uf"]);
  const descricao = firstAvailableText(service, ["Discriminacao", "xDescServ", "Descricao", "descServ", "xDesc", "DescricaoServico"]);
  const cnaeServico = firstAvailableText(service, ["CNAE", "Cnae", "cCNAE", "cnae", "cCnae"]);
  const itemServico = firstAvailableText(service, ["ItemListaServico", "itemListaServico", "cItemListaServico"]);
  const codigoServico = firstAvailableText(service, ["cTribNac", "cTribMun", "CodigoTributacaoMunicipio", "CodigoServico", "CodigoServicoNacional"]);
  const tipoServico = firstAvailableText(info, ["xTribNac", "xTribMun"]) || descricao;
  const servicoReferencia = [
    cnaeServico ? `CNAE ${cnaeServico}` : "",
    itemServico ? `Item ${itemServico}` : "",
    codigoServico ? `Cod. serviço ${codigoServico}` : "",
    tipoServico,
  ]
    .filter(Boolean)
    .join(" - ");
  const emissao = firstAvailableText(info, ["DataEmissao", "dhEmi", "dEmi", "DataEmissaoNfse", "dhProc", "dhEmiDPS"]);
  const chave = firstAvailableText(info, ["ChaveAcesso", "chNFSe"]) || (/^(NFS|DPS)\d{40,}$/.test(info.getAttribute("Id") ?? "") ? info.getAttribute("Id")!.slice(3) : "");
  const status = serviceStatus(root);
  const rawFields = [
    ...collectLeafFields(root, "nfse"),
    { key: "nfse.servico.cnae", value: cnaeServico },
    { key: "nfse.servico.item", value: itemServico },
    { key: "nfse.servico.codigo", value: codigoServico },
    { key: "nfse.servico.tipo", value: tipoServico },
  ].filter((field) => field.value);
  const finalValue = valorLiquido || Math.max(valorServico - descontos, 0);
  const valorDeducoes = deducoes ? [{ key: "nfse.servico.deducoes", value: String(deducoes) }] : [];

  if (!numero && !chave && !valorServico && !descricao && !servicoReferencia && !cnpj && !takerCnpj) return null;

  const note: NoteRow = {
    // O padrao ABRASF nao tem chave: prestador, numero e codigo identificam a nota.
    chave: chave || (cnpj && numero ? [cnpj, numero, codigoVerificacao].filter(Boolean).join("-") : `${sourceName}-${numero || codigoVerificacao || index}`),
    numero,
    serie: firstAvailableText(info, ["Serie", "serie", "SeriePrestacao"]),
    modelo: documentKindLabels[documentKind],
    emissao,
    municipio,
    uf,
    emitente,
    fantasia,
    cnpj,
    status,
    documentKind,
    operationDirection: "nao-classificada",
    counterpartyName: takerName,
    counterpartyCnpj: takerCnpj,
    motivo: status === "cancelada" ? "NFS-e com indicativo de cancelamento" : `${documentKindLabels[documentKind]} localizada`,
    protocolo: codigoVerificacao,
    itens: valorServico || servicoReferencia || descricao ? 1 : 0,
    valorProdutos: valorServico,
    descontos,
    valorNota: finalValue,
    origem: sourceName,
    rawFields: [...rawFields, ...valorDeducoes],
  };

  const product: ProductRow | undefined = valorServico || servicoReferencia || descricao ? {
    chave: note.chave,
    numero: note.numero,
    serie: note.serie,
    emissao: note.emissao,
    emitente: note.emitente,
    cnpj: note.cnpj,
    status: note.status,
    documentKind,
    operationDirection: note.operationDirection,
    counterpartyName: note.counterpartyName,
    counterpartyCnpj: note.counterpartyCnpj,
    itemNumero: "1",
    codigo: codigoServico,
    ean: "",
    descricao: servicoReferencia || descricao || "Serviço prestado",
    ncm: "",
    cest: "",
    cfop: "",
    unidade: "SERV",
    quantidade: 1,
    valorUnitario: valorServico,
    valorProduto: valorServico,
    desconto: descontos,
    totalLiquido: finalValue,
    origem: sourceName,
    rawFields: [
      ...rawFields,
      ...(taker ? collectLeafFields(taker, "tomador") : []),
      ...collectLeafFields(service, "servico"),
    ],
  } : undefined;

  return { note, product };
}

function parseServiceDocument(document: Document, sourceName: string): ParsedResult | null {
  const abrasfRoots = localElements(document, "CompNfse");
  const hasAbrasf = abrasfRoots.length > 0 || Boolean(node(document, "InfNfse") || node(document, "ListaNfse"));
  const nationalRoots = localElements(document, "infNFSe").length ? localElements(document, "infNFSe") : localElements(document, "infDPS");
  const hasNational = nationalRoots.length > 0 || Boolean(node(document, "DPS") || node(document, "NFSe"));

  if (!hasAbrasf && !hasNational) return null;

  const documentKind: DocumentKind = hasAbrasf ? "nfse-abrasf" : "nfse-nacional";
  const roots = hasAbrasf
    ? (abrasfRoots.length ? abrasfRoots : [node(document, "InfNfse") ?? document.documentElement].filter(Boolean))
    : (nationalRoots.length ? nationalRoots : [node(document, "DPS") ?? node(document, "NFSe") ?? document.documentElement].filter(Boolean));

  const parsed = roots
    .map((root, index) => parseServiceRoot(root, sourceName, documentKind, index + 1))
    .filter((item): item is { note: NoteRow; product?: ProductRow } => Boolean(item));

  if (!parsed.length) return { notes: [], products: [], invalidFiles: [sourceName], warnings: [`${sourceName}: NFS-e localizada, mas sem dados suficientes para gerar a saída.`] };

  return {
    notes: parsed.map((item) => item.note),
    products: parsed.flatMap((item) => (item.product ? [item.product] : [])),
    invalidFiles: [],
    warnings: [],
  };
}

export function parseXmlDocument(xmlText: string, sourceName: string, selectedType: SelectedDocumentType): ParsedResult {
  const parser = new DOMParser();
  const document = parser.parseFromString(xmlText, "application/xml");
  const parserError = document.getElementsByTagName("parsererror")[0];

  if (parserError) {
    return { notes: [], products: [], invalidFiles: [sourceName], warnings: [] };
  }

  const nfe = node(document, "NFe");
  const serviceDocument = parseServiceDocument(document, sourceName);
  const event = node(document, "procEventoNFe") ?? node(document, "evento");

  if (selectedType === "nfse") {
    return serviceDocument ?? { notes: [], products: [], invalidFiles: [sourceName], warnings: [`${sourceName}: o arquivo não parece ser uma NFS-e no padrão esperado.`] };
  }
  if (!nfe && event) {
    const cStat = firstText(document, "cStat");
    const reason = firstText(document, "xMotivo") || firstText(document, "descEvento");
    const chave = firstText(document, "chNFe");
    const type = firstText(event, "tpEvento");

    // Carta de correcao, manifestacao do destinatario e outros eventos nao cancelam a nota.
    if (!["110111", "110112"].includes(type)) {
      const description = firstText(event, "descEvento") || `evento ${type}`;
      return { notes: [], products: [], invalidFiles: [], warnings: [`${sourceName}: ${description} da nota ${chave.slice(25, 34).replace(/^0+/, "")}. Não muda a situação nem os valores da nota.`] };
    }
    if (cStat && !["101", "135", "136", "151", "155"].includes(cStat)) {
      return { notes: [], products: [], invalidFiles: [], warnings: [`${sourceName}: pedido de cancelamento não aceito (${reason}). A nota continua valendo.`] };
    }
    const chaveModelo = chave.slice(20, 22);
    if ((selectedType === "nfce" && chaveModelo === "55") || (selectedType === "nfe" && chaveModelo === "65")) {
      return { notes: [], products: [], invalidFiles: [], warnings: [`${sourceName}: cancelamento ignorado porque não é de ${selectedDocumentTypeLabels[selectedType]}.`] };
    }

    return {
      notes: [
        {
          chave,
          numero: chave.slice(25, 34).replace(/^0+/, ""),
          serie: chave.slice(22, 25).replace(/^0+/, ""),
          modelo: chave.slice(20, 22),
          emissao: "",
          municipio: "",
          uf: "",
          emitente: "Cancelamento sem o XML da nota",
          fantasia: "",
          cnpj: chave.slice(6, 20),
          status: "cancelada",
          documentKind: "evento",
          operationDirection: "nao-classificada",
          counterpartyName: "",
          counterpartyCnpj: "",
          motivo: "Cancelamento registrado na SEFAZ",
          protocolo: firstText(document, "nProt"),
          itens: 0,
          valorProdutos: 0,
          descontos: 0,
          valorNota: 0,
          origem: sourceName,
          rawFields: collectLeafFields(document, "evento"),
        },
      ],
      products: [],
      invalidFiles: [],
      warnings: [],
    };
  }

  if (!nfe) {
    return { notes: [], products: [], invalidFiles: [sourceName], warnings: [`${sourceName}: o arquivo não parece ser ${selectedDocumentTypeLabels[selectedType]}.`] };
  }
  const infNfe = node(nfe, "infNFe");
  const id = infNfe?.getAttribute("Id") ?? "";
  const chave = firstText(document, "chNFe") || id.replace(/^NFe/, "");
  const ide = node(nfe, "ide");
  const emit = node(nfe, "emit");
  const enderEmit = node(nfe, "enderEmit");
  const total = node(nfe, "ICMSTot");
  const dest = node(nfe, "dest");
  const destName = dest ? childText(dest, "xNome") : "";
  const destCnpj = dest ? childText(dest, "CNPJ") || childText(dest, "CPF") : "";
  const transp = node(nfe, "transp");
  const pag = node(nfe, "pag");
  const infAdic = node(nfe, "infAdic");
  const infRespTec = node(nfe, "infRespTec");
  const infNFeSupl = node(document, "infNFeSupl");
  const prot = node(document, "infProt");
  const cStat = prot ? firstText(prot, "cStat") : firstText(document, "cStat");
  const motivo = prot ? firstText(prot, "xMotivo") : firstText(document, "xMotivo");
  const status = noteStatus(cStat, motivo);
  const modelo = firstText(nfe, "mod");
  const tipoOperacao = ide ? childText(ide, "tpNF") : firstText(nfe, "tpNF");
  const documentKind = classifyNfeDocument(modelo, tipoOperacao);

  if (selectedType === "nfce" && documentKind !== "nfce") {
    return { notes: [], products: [], invalidFiles: [sourceName], warnings: [`${sourceName}: XML ignorado porque não é NFC-e modelo 65.`] };
  }

  if (selectedType === "nfe" && !["nfe-entrada", "nfe-saida", "nfe"].includes(documentKind)) {
    return { notes: [], products: [], invalidFiles: [sourceName], warnings: [`${sourceName}: XML ignorado porque não é NF-e modelo 55.`] };
  }

  const details = localElements(nfe, "det");
  const valorProdutos = numberValue(total ? childText(total, "vProd") : firstText(nfe, "vProd"));
  const descontos = numberValue(total ? childText(total, "vDesc") : firstText(nfe, "vDesc"));
  // vNFTot existe quando CBS, IBS e IS passam a somar no total da nota (NT 2025.002).
  const totalGroup = node(nfe, "total");
  const valorNota = numberValue(firstText(nfe, "vNFTot")) || numberValue(total ? childText(total, "vNF") : firstText(nfe, "vNF"));

  const noteBase: NoteRow = {
    chave,
    numero: firstText(nfe, "nNF"),
    serie: firstText(nfe, "serie"),
    modelo,
    emissao: firstText(nfe, "dhEmi") || firstText(nfe, "dEmi"),
    municipio: enderEmit ? childText(enderEmit, "xMun") : "",
    uf: enderEmit ? childText(enderEmit, "UF") : "",
    emitente: emit ? childText(emit, "xNome") : "",
    fantasia: emit ? childText(emit, "xFant") : "",
    cnpj: emit ? childText(emit, "CNPJ") || childText(emit, "CPF") : "",
    status,
    documentKind,
    operationDirection:
      documentKind === "nfe-entrada"
        ? "entrada"
        : documentKind === "nfe-saida" || documentKind === "nfce"
          ? "saida"
          : "nao-classificada",
    counterpartyName: destName,
    counterpartyCnpj: destCnpj,
    motivo: motivo || (prot ? "Protocolo localizado" : "XML sem protocolo de autorização"),
    protocolo: prot ? firstText(prot, "nProt") : "",
    itens: details.length,
    valorProdutos,
    descontos,
    valorNota,
    origem: sourceName,
    rawFields: [
      ...attributeFields(infNfe, "infNFe", ["versao"]),
      ...collectLeafFields(ide, "ide"),
      ...collectLeafFields(emit, "emit"),
      ...collectLeafFields(dest, "dest"),
      ...collectLeafFields(total, "total.ICMSTot"),
      ...Array.from(totalGroup?.children ?? []).filter((group) => group.localName !== "ICMSTot").flatMap((group) => collectLeafFields(group, `total.${group.localName}`)),
      ...collectLeafFields(transp, "transp"),
      ...collectLeafFields(pag, "pag"),
      ...collectLeafFields(infAdic, "infAdic"),
      ...collectLeafFields(infRespTec, "infRespTec"),
      ...collectLeafFields(infNFeSupl, "infNFeSupl"),
      ...collectLeafFields(prot, "protocolo.infProt"),
    ],
  };

  const products = details.map((detail) => {
    const prod = node(detail, "prod");
    const imposto = node(detail, "imposto");
    const quantidade = numberValue(prod ? childText(prod, "qCom") : "0");
    const valorUnitario = numberValue(prod ? childText(prod, "vUnCom") : "0");
    const valorProduto = numberValue(prod ? childText(prod, "vProd") : "0");
    const desconto = numberValue(prod ? childText(prod, "vDesc") : "0");

    return {
      chave,
      numero: noteBase.numero,
      serie: noteBase.serie,
      emissao: noteBase.emissao,
      emitente: noteBase.emitente,
      cnpj: noteBase.cnpj,
      status,
      documentKind,
      operationDirection: noteBase.operationDirection,
      counterpartyName: noteBase.counterpartyName,
      counterpartyCnpj: noteBase.counterpartyCnpj,
      itemNumero: detail.getAttribute("nItem") ?? "",
      codigo: prod ? childText(prod, "cProd") : "",
      ean: prod ? childText(prod, "cEAN") : "",
      descricao: prod ? childText(prod, "xProd") : "",
      ncm: prod ? childText(prod, "NCM") : "",
      cest: prod ? childText(prod, "CEST") : "",
      cfop: prod ? childText(prod, "CFOP") : "",
      unidade: prod ? childText(prod, "uCom") : "",
      quantidade,
      valorUnitario,
      valorProduto,
      desconto,
      totalLiquido: valorProduto - desconto,
      rawFields: [
        ...noteBase.rawFields,
        ...collectLeafFields(prod, "produto"),
        ...collectLeafFields(imposto, "imposto"),
      ],
      origem: sourceName,
    } satisfies ProductRow;
  });

  return { notes: [noteBase], products, invalidFiles: [], warnings: [] };
}

export function countsInTotals(status: NoteStatus) {
  return status === "autorizada" || status === "sem-protocolo";
}

export function summarize(notes: NoteRow[], invalidCount: number) {
  const totals = notes.reduce(
    (acc, note) => {
      acc[note.status] += 1;
      // Nota cancelada ou denegada conta na quantidade, mas nao no dinheiro.
      if (!countsInTotals(note.status)) return acc;
      acc.valorNotas += note.valorNota;
      acc.valorProdutos += note.valorProdutos;
      acc.descontos += note.descontos;
      acc.itens += note.itens;
      return acc;
    },
    {
      autorizada: 0,
      cancelada: 0,
      invalida: invalidCount,
      "sem-protocolo": 0,
      valorNotas: 0,
      valorProdutos: 0,
      descontos: 0,
      itens: 0,
    } as Record<NoteStatus, number> & {
      valorNotas: number;
      valorProdutos: number;
      descontos: number;
      itens: number;
    },
  );

  return totals;
}

const recordCache = new WeakMap<RawField[], Record<string, string>>();

export function rowField(row: { rawFields: RawField[] }, ...keys: string[]) {
  let record = recordCache.get(row.rawFields);
  if (!record) {
    record = fieldsToRecord(row.rawFields);
    recordCache.set(row.rawFields, record);
  }
  for (const key of keys) {
    if (record[key]) return record[key];
  }
  return "";
}

export function rowFieldBySuffix(row: { rawFields: RawField[] }, prefix: string, ...suffixes: string[]) {
  for (const suffix of suffixes) {
    const field = row.rawFields.find((item) => item.key.startsWith(prefix) && item.key.endsWith(`.${suffix}`));
    if (field?.value) return field.value;
  }
  return "";
}

export function operationLabel(direction: OperationDirection) {
  if (direction === "entrada") return "Entrada";
  if (direction === "saida") return "Saída";
  return "Não classificada";
}

function noteKey(note: { chave: string; numero: string; serie: string; origem: string }) {
  return note.chave || `${note.numero}-${note.serie}-${note.origem}`;
}

/** Junta a nota com o evento de cancelamento dela e descarta copias do mesmo XML. */
export function deduplicateNotes(notes: NoteRow[], products: ProductRow[]) {
  const byKey = new Map<string, NoteRow>();
  const score = (note: NoteRow) => (note.documentKind === "evento" ? 0 : 1) + (note.status === "sem-protocolo" ? 0 : 1);

  notes.forEach((note) => {
    const key = noteKey(note);
    const current = byKey.get(key);
    if (!current) {
      byKey.set(key, note);
      return;
    }
    const [best, other] = score(note) > score(current) || (current.documentKind === "evento" && note.documentKind !== "evento") ? [note, current] : [current, note];
    byKey.set(key, other.status === "cancelada" && best.status !== "cancelada" ? { ...best, status: "cancelada", motivo: other.motivo } : best);
  });

  const uniqueProducts = products.flatMap((product) => {
    const note = byKey.get(noteKey(product));
    return note && note.origem === product.origem ? [{ ...product, status: note.status }] : [];
  });
  return { notes: Array.from(byKey.values()), products: uniqueProducts };
}

function cleanDocumentId(value: string) {
  return value.replace(/\D/g, "");
}

/** Empresas do lote, da que aparece em mais notas para a que aparece em menos. */
export function listCompanies(notes: NoteRow[]) {
  const companies = new Map<string, { id: string; name: string; count: number }>();
  notes.forEach((note) => {
    const parties = new Map([[cleanDocumentId(note.cnpj), note.emitente], [cleanDocumentId(note.counterpartyCnpj), note.counterpartyName]]);
    parties.forEach((name, id) => {
      if (id.length < 11) return;
      const current = companies.get(id) ?? { id, name, count: 0 };
      companies.set(id, { ...current, name: current.name || name, count: current.count + 1 });
    });
  });
  return Array.from(companies.values()).sort((left, right) => right.count - left.count);
}

/** A empresa do usuario e a que aparece em mais notas. Em empate, devolve vazio. */
export function guessCompany(notes: NoteRow[]) {
  const [first, second] = listCompanies(notes);
  return first && first.count >= 2 && first.count > (second?.count ?? 0) ? first.id : "";
}

export function classifyBatchDirections(notes: NoteRow[], products: ProductRow[], selectedType: SelectedDocumentType, companyId = guessCompany(notes)) {
  if (selectedType === "nfce") return { notes, products };

  const notesByOriginalKey = new Map<string, NoteRow>();

  const classifiedNotes = notes.map((note) => {
    const fallback = note.operationDirection !== "nao-classificada" ? note.operationDirection : "saida";
    const isIssuer = Boolean(companyId) && cleanDocumentId(note.cnpj) === companyId;
    const isCounterparty = Boolean(companyId) && cleanDocumentId(note.counterpartyCnpj) === companyId;
    const operationDirection: OperationDirection = isIssuer ? fallback : isCounterparty ? "entrada" : fallback;
    const documentKind: DocumentKind = selectedType === "nfe" ? (operationDirection === "entrada" ? "nfe-entrada" : "nfe-saida") : note.documentKind;
    const classified = { ...note, operationDirection, documentKind };
    notesByOriginalKey.set(note.chave || `${note.numero}-${note.serie}-${note.origem}`, classified);
    return classified;
  });

  const classifiedProducts = products.map((product) => {
    const note = notesByOriginalKey.get(product.chave);
    const operationDirection = note?.operationDirection ?? product.operationDirection;
    const documentKind: DocumentKind = selectedType === "nfe" ? (operationDirection === "entrada" ? "nfe-entrada" : "nfe-saida") : product.documentKind;
    return {
      ...product,
      operationDirection,
      documentKind,
      counterpartyName: note?.counterpartyName ?? product.counterpartyName,
      counterpartyCnpj: note?.counterpartyCnpj ?? product.counterpartyCnpj,
    };
  });

  return { notes: classifiedNotes, products: classifiedProducts };
}
