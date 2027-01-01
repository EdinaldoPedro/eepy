import type { Metadata } from "next";
import ToolPage from "../ui/tool-page";
import GeradorDanfeTool from "./gerador-danfe-tool";

export const metadata: Metadata = {
  title: "Gerador de DANFE NF-e | Linha Ágil",
  description: "Converta XMLs de NF-e em DANFE (PDF), uma nota ou várias de uma vez.",
};

export default function GeradorDanfePage() {
  return (
    <ToolPage
      slug="gerador-danfe"
      description="Adicione os XMLs, confira a lista e baixe só as notas de que precisar."
      note="O DANFE é a representação impressa da NF-e. O documento com validade fiscal é o XML autorizado pela SEFAZ: guarde-o."
    >
      <GeradorDanfeTool model="55" />
    </ToolPage>
  );
}
