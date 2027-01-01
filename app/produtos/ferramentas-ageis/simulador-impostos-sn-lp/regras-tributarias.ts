/**
 * Tabelas e aliquotas usadas nos calculos, separadas por periodo.
 * Quando a regra mudar, o ajuste e feito aqui.
 *
 * Fontes: LC 123/2006, Anexos I a V (redacao da LC 155/2016); LC 214/2025, Anexos XVIII a XXII
 * (redacao da LC 227/2026), arts. 12, 127, 128, 344 e 347; Resolucao do Senado 61/2026 (CBS 10,5%);
 * Resolucao CGSN 200/2026 (janeiro e fevereiro de 2027 seguem as regras de 2026); acordo nas
 * ADIs 8.053 e 8.071 (CBS e IBS cobrados a partir de 01/03/2027, pendente de referendo do STF);
 * LC 224/2025 e LC 239/2026 (acrescimo na presuncao); Decreto 13.219/2026 (salario minimo).
 */
export type AnexoSimples = 1 | 2 | 3 | 4 | 5;
export type Periodo = "ate-fev-2027" | "desde-mar-2027";
export type Reparticao = Record<string, number>;

type Faixa = { aliquota: number; deducao: number; reparticao: Reparticao };

export const periodos: Array<{ id: Periodo; titulo: string; descricao: string }> = [
  {
    id: "ate-fev-2027",
    titulo: "Janeiro e fevereiro de 2027",
    descricao: "Ainda com PIS e COFINS, como em 2026.",
  },
  {
    id: "desde-mar-2027",
    titulo: "A partir de março de 2027",
    descricao: "CBS e IBS no lugar de PIS e COFINS.",
  },
];

export function periodoDaData(data: Date): Periodo {
  return data < new Date(2027, 2, 1) ? "ate-fev-2027" : "desde-mar-2027";
}

/** Salario minimo de 2027. */
export const PISO_PRO_LABORE = 1743;
/** Teto de 2026: a portaria com o teto de 2027 ainda nao tinha saido em 01/01/2027. */
export const TETO_INSS = 8475.55;

/** Referencia de 10,5% menos 0,1 ponto (LC 214, art. 347). */
export const ALIQUOTA_CBS = 10.4;
/** 0,05% estadual + 0,05% municipal em 2027 e 2028 (LC 214, art. 344). */
export const ALIQUOTA_IBS = 0.1;

export const limitesDasFaixas = [180000, 360000, 720000, 1800000, 3600000, 4800000];
export const SUBLIMITE_ICMS_ISS = 3600000;

const aliquotas: Record<AnexoSimples, number[]> = {
  1: [4, 7.3, 9.5, 10.7, 14.3, 19],
  2: [4.5, 7.8, 10, 11.2, 14.7, 30],
  3: [6, 11.2, 13.5, 16, 21, 33],
  4: [4.5, 9, 10.2, 14, 22, 33],
  5: [15.5, 18, 19.5, 20.5, 23, 30.5],
};

const deducoes: Record<AnexoSimples, number[]> = {
  1: [0, 5940, 13860, 22500, 87300, 378000],
  2: [0, 5940, 13860, 22500, 85500, 720000],
  3: [0, 9360, 17640, 35640, 125640, 648000],
  4: [0, 8100, 12420, 39780, 183780, 828000],
  5: [0, 4500, 9900, 17100, 62100, 540000],
};

const tributos = {
  "ate-fev-2027": {
    1: ["IRPJ", "CSLL", "COFINS", "PIS/Pasep", "CPP", "ICMS"],
    2: ["IRPJ", "CSLL", "COFINS", "PIS/Pasep", "CPP", "IPI", "ICMS"],
    3: ["IRPJ", "CSLL", "COFINS", "PIS/Pasep", "CPP", "ISS"],
    4: ["IRPJ", "CSLL", "COFINS", "PIS/Pasep", "ISS"],
    5: ["IRPJ", "CSLL", "COFINS", "PIS/Pasep", "CPP", "ISS"],
  },
  "desde-mar-2027": {
    1: ["IRPJ", "CSLL", "CBS", "IBS", "CPP", "ICMS"],
    2: ["IRPJ", "CSLL", "CBS", "IBS", "CPP", "IPI", "ICMS"],
    3: ["IRPJ", "CSLL", "CBS", "IBS", "CPP", "ISS"],
    4: ["IRPJ", "CSLL", "CBS", "IBS", "ISS"],
    5: ["IRPJ", "CSLL", "CBS", "IBS", "CPP", "ISS"],
  },
} as const;

const reparticoes: Record<Periodo, Record<AnexoSimples, number[][]>> = {
  "ate-fev-2027": {
    1: [
      [5.5, 3.5, 12.74, 2.76, 41.5, 34],
      [5.5, 3.5, 12.74, 2.76, 41.5, 34],
      [5.5, 3.5, 12.74, 2.76, 42, 33.5],
      [5.5, 3.5, 12.74, 2.76, 42, 33.5],
      [5.5, 3.5, 12.74, 2.76, 42, 33.5],
      [13.5, 10, 28.27, 6.13, 42.1, 0],
    ],
    2: [
      [5.5, 3.5, 11.51, 2.49, 37.5, 7.5, 32],
      [5.5, 3.5, 11.51, 2.49, 37.5, 7.5, 32],
      [5.5, 3.5, 11.51, 2.49, 37.5, 7.5, 32],
      [5.5, 3.5, 11.51, 2.49, 37.5, 7.5, 32],
      [5.5, 3.5, 11.51, 2.49, 37.5, 7.5, 32],
      [8.5, 7.5, 20.96, 4.54, 23.5, 35, 0],
    ],
    3: [
      [4, 3.5, 12.82, 2.78, 43.4, 33.5],
      [4, 3.5, 14.05, 3.05, 43.4, 32],
      [4, 3.5, 13.64, 2.96, 43.4, 32.5],
      [4, 3.5, 13.64, 2.96, 43.4, 32.5],
      [4, 3.5, 12.82, 2.78, 43.4, 33.5],
      [35, 15, 16.03, 3.47, 30.5, 0],
    ],
    4: [
      [18.8, 15.2, 17.67, 3.83, 44.5],
      [19.8, 15.2, 20.55, 4.45, 40],
      [20.8, 15.2, 19.73, 4.27, 40],
      [17.8, 19.2, 18.9, 4.1, 40],
      [18.8, 19.2, 18.08, 3.92, 40],
      [53.5, 21.5, 20.55, 4.45, 0],
    ],
    5: [
      [25, 15, 14.1, 3.05, 28.85, 14],
      [23, 15, 14.1, 3.05, 27.85, 17],
      [24, 15, 14.92, 3.23, 23.85, 19],
      [21, 15, 15.74, 3.41, 23.85, 21],
      [23, 12.5, 14.1, 3.05, 23.85, 23.5],
      [35, 15.5, 16.44, 3.56, 29.5, 0],
    ],
  },
  "desde-mar-2027": {
    1: [
      [5.5, 3.5, 15.33, 0.17, 41.5, 34],
      [5.5, 3.5, 15.33, 0.17, 41.5, 34],
      [5.5, 3.5, 15.33, 0.17, 42, 33.5],
      [5.5, 3.5, 15.33, 0.17, 42, 33.5],
      [5.5, 3.5, 15.33, 0.17, 42, 33.5],
      [13.58, 10.06, 34.02, 0, 42.34, 0],
    ],
    2: [
      [5.5, 3.5, 13.85, 0.15, 37.5, 7.5, 32],
      [5.5, 3.5, 13.85, 0.15, 37.5, 7.5, 32],
      [5.5, 3.5, 13.85, 0.15, 37.5, 7.5, 32],
      [5.5, 3.5, 13.85, 0.15, 37.5, 7.5, 32],
      [5.5, 3.5, 13.85, 0.15, 37.5, 7.5, 32],
      [8.53, 7.53, 25.22, 0, 23.59, 35.13, 0],
    ],
    3: [
      [4, 3.5, 15.43, 0.17, 43.4, 33.5],
      [4, 3.5, 16.91, 0.19, 43.4, 32],
      [4, 3.5, 16.41, 0.19, 43.4, 32.5],
      [4, 3.5, 16.41, 0.19, 43.4, 32.5],
      [4, 3.5, 15.43, 0.17, 43.4, 33.5],
      [35.09, 15.04, 19.29, 0, 30.58, 0],
    ],
    4: [
      [18.8, 15.2, 21.26, 0.24, 44.5],
      [19.8, 15.2, 24.73, 0.27, 40],
      [20.8, 15.2, 23.74, 0.26, 40],
      [17.8, 19.2, 22.75, 0.25, 40],
      [18.8, 19.2, 21.76, 0.24, 40],
      [53.71, 21.59, 24.7, 0, 0],
    ],
    5: [
      [25, 15, 16.96, 0.19, 28.85, 14],
      [23, 15, 16.96, 0.19, 27.85, 17],
      [24, 15, 17.95, 0.2, 23.85, 19],
      [21, 15, 18.94, 0.21, 23.85, 21],
      [23, 12.5, 16.96, 0.19, 23.85, 23.5],
      [35.1, 15.54, 19.78, 0, 29.58, 0],
    ],
  },
};

/** Divisao do que passa dos 5% de ISS na 5a faixa (nota (*) dos Anexos III e IV). */
const excedenteIss: Record<Periodo, Partial<Record<AnexoSimples, { acimaDe: number; reparticao: number[] }>>> = {
  "ate-fev-2027": {
    3: { acimaDe: 14.92537, reparticao: [6.02, 5.26, 19.28, 4.18, 65.26] },
    4: { acimaDe: 12.5, reparticao: [31.33, 32, 30.13, 6.54] },
  },
  "desde-mar-2027": {
    3: { acimaDe: 14.92537, reparticao: [6.02, 5.26, 23.2, 0.26, 65.26] },
    4: { acimaDe: 12.5, reparticao: [31.33, 32, 36.27, 0.4] },
  },
};

function nomear(nomes: readonly string[], valores: number[]): Reparticao {
  return Object.fromEntries(valores.map((valor, index) => [nomes[index], valor]));
}

export function faixaDoSimples(periodo: Periodo, anexo: AnexoSimples, indice: number): Faixa {
  // De marco de 2027 a dezembro de 2028 a 6a faixa fica 0,1 ponto menor.
  const reducao = periodo === "desde-mar-2027" && indice === 5 ? 0.1 : 0;
  return {
    aliquota: Number((aliquotas[anexo][indice] - reducao).toFixed(2)),
    deducao: deducoes[anexo][indice],
    reparticao: nomear(tributos[periodo][anexo], reparticoes[periodo][anexo][indice]),
  };
}

/** Percentuais do DAS por tributo, ja com o limite de 5% do ISS. Some sempre 100. */
export function reparticaoEfetiva(periodo: Periodo, anexo: AnexoSimples, indice: number, aliquotaEfetiva: number): Reparticao {
  const normal = faixaDoSimples(periodo, anexo, indice).reparticao;
  const excedente = excedenteIss[periodo][anexo];
  if (indice !== 4 || !excedente || aliquotaEfetiva <= excedente.acimaDe) return normal;
  const semIss = (aliquotaEfetiva - 5) / aliquotaEfetiva;
  return {
    ...nomear(tributos[periodo][anexo], excedente.reparticao.map((valor) => valor * semIss)),
    ISS: (5 / aliquotaEfetiva) * 100,
  };
}

/** Tributos que saem do DAS na exportacao (LC 123, art. 18, §§ 4o-A e 14). */
export const isentosNaExportacao = new Set(["PIS/Pasep", "COFINS", "CBS", "IBS", "ICMS", "ISS", "IPI"]);

export type AtividadePresumido = "servicos" | "comercio" | "cargas" | "passageiros";

export const atividadesPresumido: Array<{ id: AtividadePresumido; titulo: string; irpj: number; csll: number; iss: boolean }> = [
  { id: "servicos", titulo: "Serviços em geral", irpj: 32, csll: 32, iss: true },
  { id: "comercio", titulo: "Comércio ou indústria", irpj: 8, csll: 12, iss: false },
  { id: "cargas", titulo: "Transporte de cargas", irpj: 8, csll: 12, iss: false },
  { id: "passageiros", titulo: "Transporte de passageiros", irpj: 16, csll: 12, iss: false },
];

/** Receita do trimestre acima da qual a presuncao aumenta (R$ 5 milhoes no ano). */
export const LIMITE_TRIMESTRAL_PRESUMIDO = 1250000;
/** Acrescimo na presuncao. Em janeiro e fevereiro de 2027 a CSLL ainda usa 10%. */
export const acrescimoPresuncao: Record<Periodo, { irpj: number; csll: number }> = {
  "ate-fev-2027": { irpj: 0.2, csll: 0.1 },
  "desde-mar-2027": { irpj: 0.2, csll: 0.2 },
};

export const reducoesCbs = [
  { id: 0, titulo: "Sem redução", exemplo: "regra geral" },
  { id: 30, titulo: "Redução de 30%", exemplo: "profissões regulamentadas, como advocacia, contabilidade e engenharia" },
  { id: 60, titulo: "Redução de 60%", exemplo: "saúde, educação e outras atividades previstas na lei" },
] as const;
