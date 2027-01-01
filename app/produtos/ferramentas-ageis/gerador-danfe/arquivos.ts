// Leitura de XML, pastas e ZIP, e criacao do ZIP de saida. Tudo roda no navegador.

export type XmlFile = { path: string; bytes: Uint8Array };
export type IgnoredFile = { path: string; reason: string };
export type SourceFile = { path: string; file: File };

const maxXmlSize = 20 * 1024 * 1024;
const maxZipDepth = 3;

function extensionOf(path: string) {
  return path.includes(".") ? path.split(".").pop()!.toLowerCase() : "";
}

export function filesFromInput(list: FileList): SourceFile[] {
  return Array.from(list).map((file) => ({ path: file.webkitRelativePath || file.name, file }));
}

async function readEntry(entry: FileSystemEntry, output: SourceFile[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
    output.push({ path: entry.fullPath.replace(/^\//, ""), file });
    return;
  }

  const reader = (entry as FileSystemDirectoryEntry).createReader();
  // readEntries devolve a pasta em lotes; so termina quando vem um lote vazio.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) return;
    for (const child of batch) await readEntry(child, output);
  }
}

export async function filesFromDrop(transfer: DataTransfer): Promise<SourceFile[]> {
  // As entradas precisam ser obtidas antes do primeiro await: depois o navegador as descarta.
  const entries = Array.from(transfer.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));

  if (!entries.length) return filesFromInput(transfer.files);

  const output: SourceFile[] = [];
  for (const entry of entries) await readEntry(entry, output);
  return output;
}

async function inflateRaw(data: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZip(path: string, buffer: ArrayBuffer, depth: number, xmls: XmlFile[], ignored: IgnoredFile[]) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("ZIP inválido ou corrompido");

  const total = view.getUint16(end + 10, true);
  let offset = view.getUint32(end + 16, true);
  if (total === 0xffff || offset === 0xffffffff) throw new Error("ZIP grande demais (formato ZIP64)");

  for (let index = 0; index < total; index += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) throw new Error("ZIP inválido ou corrompido");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const fullSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const skip = view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const nameBytes = bytes.slice(offset + 46, offset + 46 + nameLength);
    const name = new TextDecoder(flags & 0x800 ? "utf-8" : "windows-1252").decode(nameBytes);
    offset += 46 + nameLength + skip;

    const extension = extensionOf(name);
    if (extension !== "xml" && extension !== "zip") continue;

    const entryPath = `${path}/${name}`;
    if (flags & 1) {
      ignored.push({ path: entryPath, reason: "ZIP protegido por senha" });
      continue;
    }
    if (extension === "xml" && fullSize > maxXmlSize) {
      ignored.push({ path: entryPath, reason: "XML maior que 20 MB" });
      continue;
    }

    try {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const packed = bytes.slice(start, start + size);
      if (method !== 0 && method !== 8) throw new Error("Compactação não suportada");
      const content = method === 0 ? packed : await inflateRaw(packed);

      if (extension === "xml") {
        xmls.push({ path: entryPath, bytes: content });
      } else if (depth >= maxZipDepth) {
        ignored.push({ path: entryPath, reason: "ZIP dentro de ZIP em níveis demais" });
      } else {
        await readZip(entryPath, content.buffer, depth + 1, xmls, ignored);
      }
    } catch (error) {
      ignored.push({ path: entryPath, reason: error instanceof Error ? error.message : "Falha ao descompactar" });
    }
  }
}

export async function collectXmls(sources: SourceFile[]) {
  const xmls: XmlFile[] = [];
  const ignored: IgnoredFile[] = [];

  for (const { path, file } of sources) {
    const extension = extensionOf(path);
    try {
      if (extension === "xml") {
        if (file.size > maxXmlSize) ignored.push({ path, reason: "XML maior que 20 MB" });
        else xmls.push({ path, bytes: new Uint8Array(await file.arrayBuffer()) });
      } else if (extension === "zip") {
        const before = xmls.length + ignored.length;
        await readZip(path, await file.arrayBuffer(), 1, xmls, ignored);
        if (xmls.length + ignored.length === before) ignored.push({ path, reason: "Nenhum XML dentro do ZIP" });
      } else {
        ignored.push({ path, reason: "Formato não aceito: use XML ou ZIP" });
      }
    } catch (error) {
      ignored.push({ path, reason: error instanceof Error ? error.message : "Falha ao ler o arquivo" });
    }
  }

  return { xmls, ignored };
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value;
});

function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Sem compressao: os PDFs ja saem comprimidos.
export function createZip(files: Array<{ name: string; bytes: Uint8Array<ArrayBuffer> }>) {
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  let centralSize = 0;

  for (const { name, bytes } of files) {
    const nameBytes = new TextEncoder().encode(name);
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true);
    common.setUint16(2, 0x800, true);
    common.setUint16(6, time, true);
    common.setUint16(8, date, true);
    common.setUint32(10, crc32(bytes), true);
    common.setUint32(14, bytes.length, true);
    common.setUint32(18, bytes.length, true);
    common.setUint16(22, nameBytes.length, true);

    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), common.buffer, nameBytes, bytes);

    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), common.buffer, tail.buffer, nameBytes);

    offset += 30 + nameBytes.length + bytes.length;
    centralSize += 46 + nameBytes.length;
  }

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}
