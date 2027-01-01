import { calcularDarfProLabore, calcularLucroPresumido, type DasResultado, type LucroPresumidoResultado } from "./calculo-das";
import { PISO_PRO_LABORE, type Periodo } from "./regras-tributarias";

export type Comparativo = {
  cargaSimples: number;
  cargaPresumido: number;
  /** Positivo: o Simples custa menos. */
  diferenca: number;
  /** null quando falta informacao para indicar um regime. */
  sugestao: "Simples Nacional" | "Lucro Presumido" | null;
  /** Cenario em que o cliente aproveita o credito de CBS e IBS. */
  comCredito: { cargaSimples: number; cargaPresumido: number } | null;
  premissas: string[];
  presumido: LucroPresumidoResultado;
  darfSimples: number;
  darfPresumido: number;
};

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const reais = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Compara o Simples ja calculado com o Lucro Presumido para o mesmo faturamento. */
export function compararRegimes({
  das,
  faturamento,
  exportacaoServico,
  periodo,
  proLabore,
}: {
  das: DasResultado;
  faturamento: number;
  exportacaoServico: boolean;
  periodo: Periodo;
  proLabore?: number;
}): Comparativo {
  const mercadoria = das.anexoUsado <= 2;
  const novo = periodo === "desde-mar-2027";
  const presumido = calcularLucroPresumido({
    valorNfse: faturamento,
    faturamentoMensal: faturamento,
    exportacaoServico,
    aliquotaIssPercent: 5,
    periodo,
    atividade: mercadoria ? "comercio" : "servicos",
    cbsInclusa: true,
  });
  // O socio retira pro-labore nos dois regimes; no Presumido basta o minimo.
  const darfSimples = calcularDarfProLabore(proLabore ?? PISO_PRO_LABORE, das.anexoUsado === 4).totalDarf;
  const darfPresumido = calcularDarfProLabore(PISO_PRO_LABORE, true).totalDarf;
  const foraDaComparacao = mercadoria ? (das.rateio.ICMS ?? 0) + (das.rateio.IPI ?? 0) : 0;
  const cargaSimples = round(das.valorDasAPagar - foraDaComparacao + darfSimples);
  const cargaPresumido = round(presumido.totalTributos + darfPresumido);
  const cbsIbs = (presumido.rateio.CBS ?? 0) + (presumido.rateio.IBS ?? 0);
  const limiteIss = das.faixa === 6 && !exportacaoServico;

  const premissas = [
    proLabore
      ? `Pró-labore de ${reais(proLabore)} no Simples e de ${reais(PISO_PRO_LABORE)} no Presumido.`
      : `Pró-labore de ${reais(PISO_PRO_LABORE)} nos dois regimes.`,
    "No Presumido há também 20% de INSS patronal sobre o pró-labore. A folha de funcionários não está na conta e pesa mais no Presumido.",
  ];
  if (mercadoria) {
    premissas.push(
      "ICMS e IPI ficaram fora dos dois lados, porque no Presumido eles dependem do estado, do produto e dos créditos das compras.",
    );
  } else if (!exportacaoServico) {
    premissas.push("ISS de 5% no Presumido, a alíquota máxima. Em muitos municípios é menor.");
  }
  if (limiteIss) {
    premissas.push("Acima de R$ 3,6 milhões em 12 meses, ICMS e ISS são pagos fora do DAS. Esse valor não está no lado do Simples.");
  }
  if (novo && !exportacaoServico) {
    premissas.push(
      "No Presumido, CBS e IBS foram considerados dentro do mesmo preço final, sem os créditos das compras e sem redução de alíquota. Os dois baixam o valor.",
    );
  }

  return {
    cargaSimples,
    cargaPresumido,
    diferenca: round(cargaPresumido - cargaSimples),
    sugestao: mercadoria || limiteIss ? null : cargaSimples <= cargaPresumido ? "Simples Nacional" : "Lucro Presumido",
    comCredito:
      novo && !exportacaoServico
        ? { cargaSimples: round(cargaSimples - das.cbsIbsNoDas), cargaPresumido: round(cargaPresumido - cbsIbs) }
        : null,
    premissas,
    presumido,
    darfSimples,
    darfPresumido,
  };
}
