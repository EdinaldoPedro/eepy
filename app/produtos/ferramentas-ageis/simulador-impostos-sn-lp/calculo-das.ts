import {
  acrescimoPresuncao,
  ALIQUOTA_CBS,
  ALIQUOTA_IBS,
  atividadesPresumido,
  faixaDoSimples,
  isentosNaExportacao,
  LIMITE_TRIMESTRAL_PRESUMIDO,
  limitesDasFaixas,
  PISO_PRO_LABORE,
  reparticaoEfetiva,
  TETO_INSS,
  type AnexoSimples,
  type AtividadePresumido,
  type Periodo,
} from "./regras-tributarias";

export type { AnexoSimples, AtividadePresumido, Periodo };
export { PISO_PRO_LABORE };

export type DasInput = {
  anexo: AnexoSimples;
  rbt12: number;
  faturamento: number;
  exportacaoServico: boolean;
  periodo: Periodo;
};

export type DasResultado = {
  anexoUsado: AnexoSimples;
  rbt12: number;
  faixa: number;
  aliquotaEfetivaPercent: number;
  valorDasAPagar: number;
  rateio: Record<string, number>;
  /** CBS + IBS dentro do DAS: o credito que o cliente do regime regular aproveita. */
  cbsIbsNoDas: number;
};

export type DasCalculo = {
  padrao: DasResultado;
  fatorR?: DasResultado;
};

export type DarfProLaboreResultado = {
  proLabore: number;
  inss: number;
  baseIrpf: number;
  irpf: number;
  /** INSS patronal de 20%, pago fora do DAS no Anexo IV e no Lucro Presumido. */
  cpp: number;
  totalDarf: number;
};

export type LucroPresumidoInput = {
  valorNfse: number;
  faturamentoMensal: number;
  exportacaoServico: boolean;
  aliquotaIssPercent: number;
  periodo: Periodo;
  atividade?: AtividadePresumido;
  /** Reducao das aliquotas de CBS e IBS: 0, 30 ou 60. */
  reducaoCbsPercent?: number;
  /** true: o valor informado e o preco final, com CBS e IBS dentro. */
  cbsInclusa?: boolean;
};

export type LucroPresumidoResultado = {
  /** Preco do servico ou produto, sem CBS e IBS. */
  valorNfse: number;
  /** O que o cliente paga: preco + CBS + IBS. */
  valorTotalNota: number;
  faturamentoMensal: number;
  receitaTrimestralEstimada: number;
  exportacaoServico: boolean;
  aliquotaIssPercent: number;
  basePresumidaTrimestral: number;
  basePresumidaCsllTrimestral: number;
  irpjTrimestral: number;
  csllTrimestral: number;
  irpjAdicionalTrimestral: number;
  proporcaoNfse: number;
  totalTributos: number;
  aliquotaEfetivaPercent: number;
  liquidoNota: number;
  rateio: Record<string, number>;
  percentuais: Record<string, number>;
};

// Tabela mensal da Lei 15.270/2025 com a reducao para quem ganha ate R$ 7.350.
const tabelaIrpf = [
  { limite: 2428.8, aliquota: 0, deducao: 0 },
  { limite: 2826.65, aliquota: 0.075, deducao: 182.16 },
  { limite: 3751.05, aliquota: 0.15, deducao: 394.16 },
  { limite: 4664.68, aliquota: 0.225, deducao: 675.49 },
  { limite: Infinity, aliquota: 0.275, deducao: 908.73 },
];
const aliquotaInssSocio = 0.11;
const inssMaximo = TETO_INSS * aliquotaInssSocio;
const aliquotaInssPatronal = 0.2;

function round(value: number, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function determinarFaixa(rbt12: number) {
  if (rbt12 > limitesDasFaixas[limitesDasFaixas.length - 1]) {
    return null;
  }

  return limitesDasFaixas.findIndex((limite) => rbt12 <= limite);
}

function calcularEmAnexo({
  anexo,
  rbt12: rbt12Informada,
  faturamento,
  exportacaoServico,
  periodo,
}: DasInput): DasResultado {
  // Primeiro mes de atividade: a RBT12 e o faturamento do mes x 12 (Res. CGSN 140, art. 22).
  const rbt12 = rbt12Informada || faturamento * 12;
  const faixaIndex = determinarFaixa(rbt12);

  if (faixaIndex === null || faixaIndex < 0) {
    throw new Error(
      "A RBT12 ultrapassa o limite de R$ 4.800.000,00 do Simples Nacional.",
    );
  }

  const { aliquota, deducao } = faixaDoSimples(periodo, anexo, faixaIndex);
  const aliquotaCheia = (((rbt12 * aliquota) / 100 - deducao) / rbt12) * 100;
  const reparticao = reparticaoEfetiva(periodo, anexo, faixaIndex, aliquotaCheia);
  const dasCheio = faturamento * (aliquotaCheia / 100);
  const rateio = Object.fromEntries(
    Object.entries(reparticao).map(([tributo, percentual]) => [
      tributo,
      exportacaoServico && isentosNaExportacao.has(tributo)
        ? 0
        : round(dasCheio * (percentual / 100)),
    ]),
  );
  const percentualDevido = exportacaoServico
    ? Object.entries(reparticao).reduce(
        (sum, [tributo, percentual]) =>
          isentosNaExportacao.has(tributo) ? sum : sum + percentual,
        0,
      )
    : 100;

  return {
    anexoUsado: anexo,
    rbt12,
    faixa: faixaIndex + 1,
    aliquotaEfetivaPercent: round(aliquotaCheia * (percentualDevido / 100), 8),
    valorDasAPagar: round(dasCheio * (percentualDevido / 100)),
    rateio,
    cbsIbsNoDas: round((rateio.CBS ?? 0) + (rateio.IBS ?? 0)),
  };
}

export function calcularDasSimplesNacional(input: DasInput): DasCalculo {
  if (!Number.isFinite(input.rbt12) || input.rbt12 < 0) {
    throw new Error("Informe uma RBT12 válida.");
  }

  if (!Number.isFinite(input.faturamento) || input.faturamento <= 0) {
    throw new Error("Informe um faturamento mensal maior que zero.");
  }

  const padrao = calcularEmAnexo(input);

  if (input.anexo === 5) {
    return {
      padrao,
      fatorR: calcularEmAnexo({ ...input, anexo: 3 }),
    };
  }

  return { padrao };
}

function calcularIrrf(baseCalculo: number, rendimentoBruto: number) {
  const faixa = tabelaIrpf.find((item) => baseCalculo <= item.limite);
  const impostoTabela = Math.max(
    0,
    (baseCalculo * (faixa?.aliquota ?? 0)) - (faixa?.deducao ?? 0),
  );
  let redutor = 0;

  if (rendimentoBruto <= 5000) {
    redutor = impostoTabela;
  } else if (rendimentoBruto <= 7350) {
    redutor = Math.min(
      Math.max(0, 978.62 - (0.133145 * rendimentoBruto)),
      impostoTabela,
    );
  }

  return round(Math.max(0, impostoTabela - redutor));
}

export function calcularDarfProLabore(
  proLabore: number,
  comPatronal = false,
): DarfProLaboreResultado {
  if (!Number.isFinite(proLabore) || proLabore < PISO_PRO_LABORE) {
    throw new Error("Informe um pró-labore igual ou maior que o salário mínimo.");
  }

  const inss = Math.min(proLabore * aliquotaInssSocio, inssMaximo);
  const baseIrpf = proLabore - inss;
  const irpf = calcularIrrf(baseIrpf, proLabore);
  const cpp = comPatronal ? round(proLabore * aliquotaInssPatronal) : 0;

  return {
    proLabore: round(proLabore),
    inss: round(inss),
    baseIrpf: round(baseIrpf),
    irpf,
    cpp,
    totalDarf: round(round(inss) + irpf + cpp),
  };
}

export function calcularLucroPresumido({
  valorNfse,
  faturamentoMensal,
  exportacaoServico,
  aliquotaIssPercent,
  periodo,
  atividade = "servicos",
  reducaoCbsPercent = 0,
  cbsInclusa = false,
}: LucroPresumidoInput): LucroPresumidoResultado {
  if (!Number.isFinite(valorNfse) || valorNfse <= 0) {
    throw new Error("Informe um valor da nota maior que zero.");
  }

  if (!Number.isFinite(faturamentoMensal) || faturamentoMensal <= 0) {
    throw new Error("Informe o faturamento mensal maior que zero.");
  }

  if (valorNfse > faturamentoMensal) {
    throw new Error("O valor da nota não pode ser maior que o faturamento mensal.");
  }

  const regra = atividadesPresumido.find((item) => item.id === atividade)!;
  const temIss = regra.iss && !exportacaoServico;

  if (
    temIss &&
    (!Number.isFinite(aliquotaIssPercent) ||
      aliquotaIssPercent < 2 ||
      aliquotaIssPercent > 5)
  ) {
    throw new Error("Informe uma alíquota de ISS entre 2% e 5%.");
  }

  const issFracao = temIss ? aliquotaIssPercent / 100 : 0;
  const temCbs = periodo === "desde-mar-2027" && !exportacaoServico;
  const reducao = 1 - reducaoCbsPercent / 100;
  const cbsFracao = temCbs ? (ALIQUOTA_CBS / 100) * reducao * (1 - issFracao) : 0;
  const ibsFracao = temCbs ? (ALIQUOTA_IBS / 100) * reducao * (1 - issFracao) : 0;
  // CBS e IBS sao cobrados sobre o preco sem ISS e somados a ele (LC 214, art. 12, § 2o).
  const divisor = cbsInclusa ? 1 + cbsFracao + ibsFracao : 1;
  const preco = valorNfse / divisor;
  const receitaMensal = faturamentoMensal / divisor;

  const receitaTrimestral = receitaMensal * 3;
  const excedente = Math.max(0, receitaTrimestral - LIMITE_TRIMESTRAL_PRESUMIDO);
  const acrescimo = acrescimoPresuncao[periodo];
  const baseIrpj = (regra.irpj / 100) * (receitaTrimestral + excedente * acrescimo.irpj);
  const baseCsll = (regra.csll / 100) * (receitaTrimestral + excedente * acrescimo.csll);
  const csllTrimestral = baseCsll * 0.09;
  const irpjTrimestral = baseIrpj * 0.15;
  const irpjAdicionalTrimestral = Math.max(0, baseIrpj - 60000) * 0.1;
  const proporcaoNfse = preco / receitaTrimestral;

  const contribuicoes: Record<string, number> =
    periodo === "desde-mar-2027"
      ? { CBS: round(preco * cbsFracao), IBS: round(preco * ibsFracao) }
      : {
          PIS: exportacaoServico ? 0 : round(preco * 0.0065),
          COFINS: exportacaoServico ? 0 : round(preco * 0.03),
        };
  const rateio: Record<string, number> = {
    ...contribuicoes,
    ...(regra.iss ? { ISS: round(preco * issFracao) } : {}),
    CSLL: round(csllTrimestral * proporcaoNfse),
    IRPJ: round(irpjTrimestral * proporcaoNfse),
    "IRPJ adicional": round(irpjAdicionalTrimestral * proporcaoNfse),
  };
  const valorTotalNota = cbsInclusa
    ? round(valorNfse)
    : round(preco + (rateio.CBS ?? 0) + (rateio.IBS ?? 0));
  const totalTributos = round(
    Object.values(rateio).reduce((sum, valor) => sum + valor, 0),
  );
  const percentuais = Object.fromEntries(
    Object.entries(rateio).map(([tributo, valor]) => [
      tributo,
      round((valor / valorTotalNota) * 100, 8),
    ]),
  );

  return {
    valorNfse: round(preco),
    valorTotalNota,
    faturamentoMensal: round(receitaMensal),
    receitaTrimestralEstimada: round(receitaTrimestral),
    exportacaoServico,
    aliquotaIssPercent: round(issFracao * 100, 4),
    basePresumidaTrimestral: round(baseIrpj),
    basePresumidaCsllTrimestral: round(baseCsll),
    irpjTrimestral: round(irpjTrimestral),
    csllTrimestral: round(csllTrimestral),
    irpjAdicionalTrimestral: round(irpjAdicionalTrimestral),
    proporcaoNfse: round(proporcaoNfse * 100, 8),
    totalTributos,
    aliquotaEfetivaPercent: round((totalTributos / valorTotalNota) * 100, 8),
    liquidoNota: round(valorTotalNota - totalTributos),
    rateio,
    percentuais,
  };
}
