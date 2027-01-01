import type { Metadata } from "next";
import ToolPage from "../ui/tool-page";
import NotasConverter from "./notas-converter";

export const metadata: Metadata = {
  title: "Conversor de notas para Excel e PDF | Linha Ágil",
  description: "Converta XMLs de NFC-e, NF-e e NFS-e em planilha do Excel ou relatório em PDF.",
};

export default function ConversorNotasPage() {
  return (
    <ToolPage
      slug="conversor-notas"
      description="Escolha o tipo de nota, adicione os XMLs e baixe a planilha ou o relatório."
      note="Confira os totais antes de usar os dados. O documento com validade fiscal é o XML autorizado."
    >
      <NotasConverter />
    </ToolPage>
  );
}
