import { Calculator, FileSpreadsheet, FileText, Receipt, ReceiptText, type LucideIcon } from "lucide-react";

export type Ferramenta = {
  href: string;
  icon: LucideIcon;
  group: "notas" | "calculos";
  title: string;
  description: string;
  tags: string[];
  action: string;
};

export const baseHref = "/produtos/ferramentas-ageis";

export const grupos = [
  { id: "notas", title: "Notas fiscais", description: "Leia XMLs e gere planilhas, relatórios e DANFEs." },
  { id: "calculos", title: "Cálculos e simulações", description: "Estime impostos e descubra o valor certo para emitir." },
] as const;

export const ferramentas: Ferramenta[] = [
  {
    href: `${baseHref}/conversor-notas`,
    icon: FileSpreadsheet,
    group: "notas",
    title: "Conversor de notas para Excel e PDF",
    description: "Transforme XMLs em uma planilha detalhada, por produto ou por nota, ou em um relatório resumido.",
    tags: ["NFC-e", "NF-e", "NFS-e"],
    action: "Converter notas",
  },
  {
    href: `${baseHref}/gerador-danfe`,
    icon: FileText,
    group: "notas",
    title: "Gerador de DANFE NF-e",
    description: "Gere o DANFE em PDF de uma nota ou de várias de uma vez, em arquivos separados ou em um PDF único.",
    tags: ["NF-e", "A4"],
    action: "Gerar DANFE NF-e",
  },
  {
    href: `${baseHref}/gerador-danfe-nfce`,
    icon: Receipt,
    group: "notas",
    title: "Gerador de DANFE NFC-e",
    description: "Gere o cupom em PDF, com QR Code, no tamanho da bobina da sua impressora.",
    tags: ["NFC-e", "80 mm", "58 mm"],
    action: "Gerar DANFE NFC-e",
  },
  {
    href: `${baseHref}/simulador-impostos-sn-lp`,
    icon: Calculator,
    group: "calculos",
    title: "Simulador de Simples Nacional e Lucro Presumido",
    description: "Estime os impostos do mês em cada regime e veja quanto sobra depois deles.",
    tags: ["DAS", "Fator R", "IRPJ e CSLL"],
    action: "Simular impostos",
  },
  {
    href: `${baseHref}/compor-valor-bruto-nfse`,
    icon: ReceiptText,
    group: "calculos",
    title: "Calculadora de valor bruto da NFS-e",
    description: "Informe quanto precisa receber e descubra por qual valor emitir a nota, já com impostos e custos.",
    tags: ["NFS-e", "Relatório em PDF"],
    action: "Calcular valor bruto",
  },
];
