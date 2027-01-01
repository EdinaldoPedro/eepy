// Code 128 da chave de acesso. Usa o conjunto C (pares de digitos) e troca para o
// conjunto B apenas nos trechos com letras do CNPJ alfanumerico.

const patterns = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

const codeC = 99;
const codeB = 100;
const startB = 104;
const startC = 105;
const stop = 106;

/** Larguras alternadas de barra e espaco, em modulos, comecando por barra. */
export function code128(value: string): number[] {
  const symbols: number[] = [];
  let mode = "";
  let index = 0;

  while (index < value.length) {
    const digits = /^\d*/.exec(value.slice(index))![0].length;
    const useC = digits >= 2 && (digits % 2 === 0 || mode === "C") && (digits >= 4 || mode === "C" || digits === value.length);
    const next = useC ? "C" : "B";
    if (mode !== next) {
      symbols.push(mode ? (next === "C" ? codeC : codeB) : next === "C" ? startC : startB);
      mode = next;
    }
    if (useC) {
      symbols.push(Number(value.slice(index, index + 2)));
      index += 2;
    } else {
      symbols.push(value.charCodeAt(index) - 32);
      index += 1;
    }
  }

  const check = symbols.reduce((sum, symbol, position) => sum + symbol * Math.max(position, 1), 0) % 103;
  return [...symbols, check, stop].flatMap((symbol) => Array.from(patterns[symbol], Number));
}
