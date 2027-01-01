// Leitura de NF-e (modelo 55) e NFC-e (modelo 65). Aproveita a logica do script converso_NFe.py: limpa problemas
// comuns do arquivo antes de interpretar. XML truncado e recusado em vez de
// "remendado", para nunca gerar um DANFE com dados faltando.

export type NfeStatus = "autorizada" | "cancelada" | "denegada" | "sem-protocolo";

export type Model = "55" | "65";

export const modelLabels: Record<Model, string> = { "55": "NF-e", "65": "NFC-e" };

export type Nfe = {
  key: string;
  path: string;
  number: string;
  series: string;
  issuer: string;
  recipient: string;
  issuedAt: string;
  total: number;
  status: NfeStatus;
  homologation: boolean;
  repaired: boolean;
  protocol: string;
  infNFe: Element;
  infProt?: Element;
};

export type XmlResult = {
  notes: Nfe[];
  canceledKeys: string[];
  ignored: Array<{ path: string; reason: string }>;
};

export const statusLabels: Record<NfeStatus, string> = {
  autorizada: "Autorizada",
  cancelada: "Cancelada",
  denegada: "Denegada",
  "sem-protocolo": "Sem protocolo",
};

/** Filho direto pelo caminho de nomes locais, ex.: child(infNFe, "emit/enderEmit"). */
export function child(root: Element | undefined, path: string): Element | undefined {
  return path
    .split("/")
    .reduce<Element | undefined>((current, name) => current && Array.from(current.children).find((item) => item.localName === name), root);
}

export function children(root: Element | undefined, name: string) {
  return root ? Array.from(root.children).filter((item) => item.localName === name) : [];
}

export function text(root: Element | undefined, path: string) {
  return child(root, path)?.textContent?.trim() ?? "";
}

function all(root: Document | Element, name: string) {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { content: new TextDecoder("utf-16le").decode(bytes), fallback: true };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { content: new TextDecoder("utf-16be").decode(bytes), fallback: true };
  try {
    return { content: new TextDecoder("utf-8", { fatal: true }).decode(bytes), fallback: false };
  } catch {
    return { content: new TextDecoder("windows-1252").decode(bytes), fallback: true };
  }
}

function parse(content: string) {
  const document = new DOMParser().parseFromString(content, "text/xml");
  return document.getElementsByTagName("parsererror").length ? null : document;
}

function readDocument(bytes: Uint8Array) {
  const { content } = decode(bytes);
  const withoutDeclaration = content.trim().replace(/^<\?xml[^>]*\?>/, "");
  const direct = parse(withoutDeclaration);
  if (direct) return { document: direct, repaired: false };

  const cleaned = withoutDeclaration
    // Texto antes da primeira tag ou depois da ultima.
    .replace(/^[^<]+/, "")
    .replace(/[^>]+$/, "")
    .replace(/^<\?xml[^>]*\?>/, "")
    // Caracteres de controle proibidos no XML 1.0.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    // "&" solto, como em "SILVA & FILHOS".
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)/gi, "&amp;");
  const repaired = parse(cleaned);
  return repaired ? { document: repaired, repaired: true } : null;
}

// Desde 2026 o CNPJ dentro da chave pode ter letras; o valor de cada caractere e o codigo ASCII menos 48.
export function isValidKey(key: string) {
  if (!/^\d{6}[\dA-Z]{12}\d{26}$/.test(key)) return false;
  let sum = 0;
  for (let index = 0; index < 43; index += 1) {
    sum += (key.charCodeAt(42 - index) - 48) * (2 + (index % 8));
  }
  const rest = sum % 11;
  return Number(key[43]) === (rest < 2 ? 0 : 11 - rest);
}

function statusFrom(code: string): NfeStatus {
  if (["100", "150"].includes(code)) return "autorizada";
  if (["101", "151", "155"].includes(code)) return "cancelada";
  if (["110", "205", "301", "302", "303"].includes(code)) return "denegada";
  return "sem-protocolo";
}

/** URL do QR Code gravada pelo emissor. So serve se for desta nota: ela nao pode ser recriada aqui. */
export function qrCodeOf(nfe: Nfe) {
  const content = text(nfe.infNFe.parentElement ?? undefined, "infNFeSupl/qrCode");
  return content.includes(nfe.key) ? content : "";
}

export function readXml(path: string, bytes: Uint8Array, expected: Model): XmlResult {
  const result: XmlResult = { notes: [], canceledKeys: [], ignored: [] };
  const ignore = (reason: string) => result.ignored.push({ path, reason });
  const parsed = readDocument(bytes);

  if (!parsed) {
    ignore("XML corrompido ou incompleto");
    return result;
  }

  const { document, repaired } = parsed;
  const protocols = new Map(all(document, "infProt").map((item) => [text(item, "chNFe"), item]));
  const invoices = all(document, "infNFe");

  for (const infNFe of invoices) {
    const model = text(infNFe, "ide/mod");
    const key = (infNFe.getAttribute("Id") ?? "").replace(/^NFe/, "");

    if (model !== expected) {
      const other = model === "55" || model === "65" ? `É ${modelLabels[model]} (modelo ${model}); esta ferramenta gera DANFE de ` : "Não é ";
      ignore(`${other}${modelLabels[expected]}`);
      continue;
    }
    if (!isValidKey(key)) {
      ignore("Chave de acesso ausente ou inválida");
      continue;
    }
    if (!children(infNFe, "det").length || !text(infNFe, "total/ICMSTot/vNF")) {
      ignore("Nota incompleta: faltam itens ou totais");
      continue;
    }

    const protocol = protocols.get(key);
    const received = text(protocol, "dhRecbto");
    const number = text(protocol, "nProt");
    result.notes.push({
      key,
      path,
      number: text(infNFe, "ide/nNF"),
      series: text(infNFe, "ide/serie"),
      issuer: text(infNFe, "emit/xNome"),
      recipient: text(infNFe, "dest/xNome"),
      issuedAt: text(infNFe, "ide/dhEmi") || text(infNFe, "ide/dEmi"),
      total: Number(text(infNFe, "total/ICMSTot/vNF")),
      status: statusFrom(text(protocol, "cStat")),
      homologation: text(infNFe, "ide/tpAmb") === "2",
      repaired,
      protocol: number ? `${number}${received ? ` - ${dateBr(received)} ${timeBr(received)}` : ""}` : "",
      infNFe,
      infProt: protocol,
    });
  }

  if (invoices.length) return result;

  // Evento separado: o cancelamento so vale se a SEFAZ registrou (135, 136 ou 155).
  const returns = all(document, "retEvento").flatMap((item) => children(item, "infEvento"));
  const canceled = returns.filter(
    (item) => ["110111", "110112"].includes(text(item, "tpEvento")) && ["135", "136", "155"].includes(text(item, "cStat")),
  );
  result.canceledKeys.push(...canceled.map((item) => text(item, "chNFe")).filter(Boolean));

  if (canceled.length) ignore("Evento de cancelamento: usado para marcar a nota, não gera DANFE");
  else if (all(document, "infEvento").length) ignore("É um evento da nota (ex.: carta de correção), não a nota");
  else ignore(`Não é um XML de ${modelLabels[expected]}`);
  return result;
}

// As datas sao exibidas como estao no XML, sem converter fuso horario.
export function dateBr(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

export function timeBr(value: string) {
  return /T(\d{2}:\d{2}:\d{2})/.exec(value)?.[1] ?? "";
}
