import { ChevronLeft, ChevronRight } from "lucide-react";

export const itensPorPagina = 10;

/** Recorte da pagina atual. Se a lista encolher, volta para a ultima pagina que existe. */
export function paginar<T>(items: T[], page: number) {
  const pages = Math.max(1, Math.ceil(items.length / itensPorPagina));
  const current = Math.min(page, pages);
  const start = (current - 1) * itensPorPagina;
  return { current, pages, start, items: items.slice(start, start + itensPorPagina) };
}

const buttonClass =
  "inline-flex h-11 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-4 text-sm font-semibold text-slate-100 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40";

export default function Paginacao({ total, page, onChange }: { total: number; page: number; onChange: (page: number) => void }) {
  const pages = Math.ceil(total / itensPorPagina);
  if (pages <= 1) return null;
  const start = (page - 1) * itensPorPagina;

  return (
    <nav aria-label="Páginas da lista" className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p aria-live="polite" className="text-sm text-slate-400">
        {start + 1} a {Math.min(start + itensPorPagina, total)} de {total} notas
      </p>
      <div className="flex items-center gap-2">
        <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className={buttonClass}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          Anterior
        </button>
        <span className="px-1 text-sm text-slate-300">{page} / {pages}</span>
        <button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)} className={buttonClass}>
          Próxima
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
