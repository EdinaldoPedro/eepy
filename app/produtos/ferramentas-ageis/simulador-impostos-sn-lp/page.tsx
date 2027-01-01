import type { Metadata } from "next";
import ToolPage from "../ui/tool-page";
import SimulatorModePicker from "../ui/simulator-mode-picker";

export const metadata: Metadata = {
  title: "Simulador de Simples Nacional e Lucro Presumido | Linha Ágil",
  description: "Estime os impostos no Simples Nacional e no Lucro Presumido e veja o valor líquido.",
};

export default function SimuladorImpostosPage() {
  return (
    <ToolPage
      slug="simulador-impostos-sn-lp"
      description="Escolha o regime, informe os dados do mês e veja os impostos e o valor líquido estimado."
      note="Os valores são estimativas para apoio à análise. A validação final depende do contexto fiscal completo."
    >
      <SimulatorModePicker />
    </ToolPage>
  );
}
