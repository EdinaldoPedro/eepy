import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Ferramenta } from "../ferramentas";

export default function ToolCard({ tool, compact = false }: { tool: Ferramenta; compact?: boolean }) {
  const Icon = tool.icon;

  return (
    <Link href={tool.href} className="surface-card group flex h-full flex-col rounded-[24px] border border-white/10 p-5 transition-colors duration-300 hover:border-cyan-300/40 md:p-6">
      <div className="flex items-start gap-4">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-orange-400/12 text-orange-200">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className={`font-semibold text-white ${compact ? "text-base leading-6" : "text-xl leading-7"}`}>
          {/* Evita separar "NFC-" de "e" na quebra de linha. */}
          {tool.title.split(/(\S+-e\b)/).map((part, index) => (index % 2 ? <span key={index} className="whitespace-nowrap">{part}</span> : part))}
        </h3>
      </div>
      {compact ? null : (
        <>
          <p className="mt-4 text-sm leading-6 text-slate-300">{tool.description}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {tool.tags.map((tag) => <li key={tag} className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">{tag}</li>)}
          </ul>
        </>
      )}
      <span className="mt-auto flex items-center gap-2 pt-5 text-sm font-semibold text-cyan-100">
        {tool.action}
        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
      </span>
    </Link>
  );
}
