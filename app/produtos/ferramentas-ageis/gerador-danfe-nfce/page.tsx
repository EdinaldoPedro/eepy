import type { Metadata } from "next";
import ToolPage from "../ui/tool-page";
import GeradorDanfeTool from "../gerador-danfe/gerador-danfe-tool";

export const metadata: Metadata = {
  title: "Gerador de DANFE NFC-e | Linha Ágil",
  description: "Converta XMLs de NFC-e no cupom DANFE (PDF), uma nota ou várias de uma vez.",
};

export default function GeradorDanfeNfcePage() {
  return (
    <ToolPage
      slug="gerador-danfe-nfce"
      description="Adicione os XMLs, confira a lista e baixe os cupons com QR Code."
      note="O DANFE é a representação impressa da NFC-e, aqui no layout do manual nacional, versão 6.1. O documento com validade fiscal é o XML autorizado pela SEFAZ: guarde-o."
    >
      <GeradorDanfeTool model="65" />
    </ToolPage>
  );
}
