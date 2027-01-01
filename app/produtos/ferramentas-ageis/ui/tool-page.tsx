import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { baseHref, ferramentas } from "../ferramentas";
import AgioAmbientBackground from "./agio-ambient-background";
import ToolCard from "./tool-card";

type ToolPageProps = {
  slug: string;
  description: string;
  note: string;
  children: ReactNode;
};

/** Estrutura comum das ferramentas: caminho, titulo, conteudo e atalhos para as outras. */
export default function ToolPage({ slug, description, note, children }: ToolPageProps) {
  const href = `${baseHref}/${slug}`;
  const tool = ferramentas.find((item) => item.href === href);

  return (
    <>
      <AgioAmbientBackground variant="simulator" />
      <main className="agio-page relative z-10 mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-8 text-white sm:px-6 md:py-12 lg:px-10">
        <nav aria-label="Você está em">
          <ol className="flex flex-wrap items-center gap-x-2 text-sm text-slate-400">
            <li><Link href="/" className="inline-block py-2 hover:text-white">eepy</Link></li>
            <li aria-hidden="true"><ChevronRight className="h-4 w-4" /></li>
            <li><Link href={baseHref} className="inline-block py-2 hover:text-white">Linha Ágil</Link></li>
            <li aria-hidden="true" className="hidden sm:block"><ChevronRight className="h-4 w-4" /></li>
            <li aria-current="page" className="hidden text-slate-200 sm:block">{tool?.title}</li>
          </ol>
        </nav>

        <h1 className="mt-4 max-w-4xl text-3xl font-semibold leading-tight text-white md:text-4xl">{tool?.title}</h1>
        <p className="mt-3 max-w-3xl text-base leading-7 text-slate-300">{description}</p>

        <div className="mt-8">{children}</div>
        <p className="mt-6 text-sm leading-6 text-slate-400">{note}</p>

        <section aria-labelledby="outras-ferramentas" className="mt-14 border-t border-white/10 pt-8">
          <h2 id="outras-ferramentas" className="text-xl font-semibold text-white">Outras ferramentas</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {ferramentas.filter((item) => item.href !== href).map((item) => <ToolCard key={item.href} tool={item} compact />)}
          </div>
        </section>
      </main>
    </>
  );
}
