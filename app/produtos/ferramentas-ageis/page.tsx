import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ferramentas, grupos } from "./ferramentas";
import AgioAmbientBackground from "./ui/agio-ambient-background";
import ToolCard from "./ui/tool-card";

export const metadata: Metadata = {
  title: "Linha Ágil | eepy",
  description: "Ferramentas fiscais da eepy: converta XMLs, gere DANFEs, simule impostos e calcule o valor bruto da NFS-e.",
};

export default function FerramentasAgiesPage() {
  return (
    <>
      <AgioAmbientBackground variant="hub" />
      <main className="agio-page relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-8 text-white sm:px-6 md:py-12 lg:px-10">
        <Link href="/" className="inline-flex w-fit items-center gap-2 py-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Voltar ao portfólio
        </Link>

        <p className="mt-6 text-sm font-semibold text-orange-200">Linha Ágil</p>
        <h1 className="mt-2 max-w-3xl text-4xl font-semibold leading-tight text-white md:text-5xl">Ferramentas para a rotina fiscal</h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-slate-300">
          Converta notas, gere DANFEs e faça cálculos de impostos direto no navegador, sem instalar nada.
        </p>

        {grupos.map((grupo) => (
          <section key={grupo.id} aria-labelledby={`grupo-${grupo.id}`} className="mt-12">
            <h2 id={`grupo-${grupo.id}`} className="text-2xl font-semibold text-white">{grupo.title}</h2>
            <p className="mt-1 text-sm leading-6 text-slate-400">{grupo.description}</p>
            <div className={`mt-5 grid gap-4 md:grid-cols-2 ${grupo.id === "notas" ? "lg:grid-cols-3" : ""}`}>
              {ferramentas.filter((tool) => tool.group === grupo.id).map((tool) => <ToolCard key={tool.href} tool={tool} />)}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}
