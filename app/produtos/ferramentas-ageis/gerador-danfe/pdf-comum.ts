// Medidas, formatos e textos usados pelos dois DANFEs (NF-e e NFC-e).

import type { PDFFont } from "pdf-lib";
import { text } from "./nfe-xml";

export const mm = 72 / 25.4;

export type Fonts = { regular: PDFFont; bold: PDFFont; charset: Set<number> };
export type Align = "left" | "center" | "right";

export function number(value: string, min = 2, max = min) {
  if (!value) return "";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value;
  return parsed.toLocaleString("pt-BR", { minimumFractionDigits: min, maximumFractionDigits: max });
}

export const money = (value: string) => number(value || "0");

export function taxId(root: Element | undefined) {
  const cnpj = text(root, "CNPJ");
  const cpf = text(root, "CPF");
  if (cnpj) return cnpj.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
  if (cpf) return cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return text(root, "idEstrangeiro");
}

export const cep = (value: string) => value.replace(/^(\d{5})(\d{3})$/, "$1-$2");
const charWidths = new WeakMap<PDFFont, Map<string, number>>();

/**
 * Largura real do texto desenhado. A medida da pdf-lib desconta o ajuste entre letras
 * (kerning), que ela nao aplica ao desenhar, e por isso o texto passava da caixa.
 */
export function textWidth(font: PDFFont, value: string, size: number) {
  let widths = charWidths.get(font);
  if (!widths) charWidths.set(font, (widths = new Map()));
  let total = 0;
  for (const char of value) {
    let unit = widths.get(char);
    if (unit === undefined) widths.set(char, (unit = font.widthOfTextAtSize(char, 1000)));
    total += unit;
  }
  return (total * size) / 1000;
}

export const joined = (parts: string[], separator = ", ") => parts.filter(Boolean).join(separator);

// As fontes padrao do PDF cobrem o alfabeto latino; o que estiver fora disso vira "?".
export function printable(value: string, fonts: Fonts) {
  return Array.from(value.normalize("NFC").replace(/\s+/g, " ").trim(), (char) => (fonts.charset.has(char.codePointAt(0)!) ? char : "?")).join("");
}

export function wrap(value: string, font: PDFFont, size: number, widthMm: number, fonts: Fonts) {
  const limit = widthMm * mm;
  const fits = (content: string) => textWidth(font, content, size) <= limit;
  const lines: Array<{ text: string; end: boolean }> = [];

  for (const paragraph of value.split(/\r?\n/)) {
    let current = "";
    for (let word of printable(paragraph, fonts).split(" ")) {
      const candidate = current ? `${current} ${word}` : word;
      if (fits(candidate)) {
        current = candidate;
        continue;
      }
      if (current) lines.push({ text: current, end: false });
      while (!fits(word)) {
        let cut = word.length - 1;
        while (cut > 1 && !fits(word.slice(0, cut))) cut -= 1;
        lines.push({ text: word.slice(0, cut), end: false });
        word = word.slice(cut);
      }
      current = word;
    }
    if (current) lines.push({ text: current, end: true });
  }
  return lines;
}
