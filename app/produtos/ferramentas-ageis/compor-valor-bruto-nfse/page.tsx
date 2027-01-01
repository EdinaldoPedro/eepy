import type { Metadata } from "next";
import ToolPage from "../ui/tool-page";
import ValorBrutoNfseTool from "./valor-bruto-nfse-tool";

export const metadata: Metadata = {
  title: "Calculadora de valor bruto da NFS-e | Linha Ágil",
  description: "Calcule por qual valor emitir a NFS-e para receber o líquido desejado.",
};

export default function ComporValorBrutoNfsePage() {
  return (
    <ToolPage
      slug="compor-valor-bruto-nfse"
      description="Informe quanto precisa receber. A calculadora mostra por qual valor emitir a nota."
      note="O resultado é uma estimativa com base nos percentuais e custos que você informar."
    >
      <ValorBrutoNfseTool />
    </ToolPage>
  );
}
