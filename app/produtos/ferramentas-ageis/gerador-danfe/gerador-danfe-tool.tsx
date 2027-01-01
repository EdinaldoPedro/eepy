"use client";

import { useMemo, useRef, useState, type DragEvent } from "react";
import { AlertTriangle, Download, Eye, FileArchive, FileText, FolderOpen, Loader2, Search, ShieldCheck, Trash2, UploadCloud, X } from "lucide-react";
import Paginacao, { paginar } from "../ui/paginacao";
import { collectXmls, createZip, filesFromDrop, filesFromInput, type IgnoredFile, type SourceFile } from "./arquivos";
import type { NfceOptions } from "./danfe-nfce-pdf";
import { dateBr, modelLabels, qrCodeOf, readXml, statusLabels, type Model, type Nfe, type NfeStatus } from "./nfe-xml";

type OutputMode = "separados" | "unico";
type NameMode = "chave" | "numero" | "emitente";

const nameModes: Array<{ id: NameMode; label: string }> = [
  { id: "chave", label: "Chave de acesso" },
  { id: "numero", label: "Número da nota" },
  { id: "emitente", label: "Emitente e número" },
];

const statusTones: Record<NfeStatus, string> = {
  autorizada: "border-cyan-300/25 bg-cyan-300/10 text-cyan-100",
  cancelada: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  denegada: "border-rose-300/30 bg-rose-300/10 text-rose-100",
  "sem-protocolo": "border-orange-300/30 bg-orange-300/10 text-orange-100",
};

const optionClass = (active: boolean) =>
  `rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${active ? "border-cyan-300/50 bg-cyan-300/12 text-white" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/8"}`;

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function fileName(note: Nfe, mode: NameMode, model: Model) {
  const number = `${model === "65" ? "NFCe" : "NFe"}_${note.number}_serie_${note.series}`;
  const issuer = note.issuer.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\s+/g, "_").slice(0, 60);
  const base = mode === "chave" ? note.key : mode === "numero" ? number : `${issuer}_${number}`;
  return `${base}_DANFE`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function createDocument(model: Model, options: NfceOptions) {
  if (model === "65") return (await import("./danfe-nfce-pdf")).createNfceDocument(options);
  return (await import("./danfe-pdf")).createDanfeDocument();
}

async function buildPdf(note: Nfe, name: string, model: Model, options: NfceOptions) {
  const pdf = await createDocument(model, options);
  pdf.add(note);
  return pdf.save(name);
}

export default function GeradorDanfeTool({ model }: { model: Model }) {
  const [nfceOptions, setNfceOptions] = useState<NfceOptions>({ paper: 80, summarized: false });
  const [loadedNotes, setLoadedNotes] = useState<Nfe[]>([]);
  const [canceledKeys, setCanceledKeys] = useState<Set<string>>(new Set());
  const [ignored, setIgnored] = useState<IgnoredFile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [output, setOutput] = useState<OutputMode>("separados");
  const [nameMode, setNameMode] = useState<NameMode>("chave");
  const [progress, setProgress] = useState<{ label: string; done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const cancelRequested = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const busy = progress !== null;
  // O cancelamento pode chegar em um XML separado, antes ou depois da nota.
  const notes = useMemo(
    () => loadedNotes.map((note) => (canceledKeys.has(note.key) ? { ...note, status: "cancelada" as const } : note)),
    [loadedNotes, canceledKeys],
  );
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? notes.filter((note) => `${note.number} ${note.issuer} ${note.recipient} ${note.key} ${statusLabels[note.status]}`.toLowerCase().includes(term)) : notes;
  }, [notes, search]);
  const listPage = paginar(visible, page);
  const chosen = notes.filter((note) => selected.has(note.key));
  const allVisibleSelected = visible.length > 0 && visible.every((note) => selected.has(note.key));

  async function importFiles(getSources: () => SourceFile[] | Promise<SourceFile[]>) {
    if (busy) return;
    setErrors([]);
    setProgress({ label: "Abrindo arquivos", done: 0, total: 0 });
    try {
      const { xmls, ignored: skipped } = await collectXmls(await getSources());
      const byKey = new Map(loadedNotes.map((note) => [note.key, note]));
      const canceled = new Set(canceledKeys);
      const added: string[] = [];

      for (const [index, xml] of xmls.entries()) {
        if (index % 20 === 0) {
          setProgress({ label: "Lendo XMLs", done: index, total: xmls.length });
          await nextFrame();
        }
        const result = readXml(xml.path, xml.bytes, model);
        skipped.push(...result.ignored);
        result.canceledKeys.forEach((key) => canceled.add(key));
        for (const note of result.notes) {
          const current = byKey.get(note.key);
          if (!current) added.push(note.key);
          else skipped.push({ path: note.path, reason: `Nota ${note.number} repetida` });
          // Entre repetidas, fica a que tem o protocolo de autorizacao.
          if (!current || (!current.protocol && note.protocol)) byKey.set(note.key, note);
        }
      }

      setLoadedNotes([...byKey.values()]);
      setCanceledKeys(canceled);
      setSelected((current) => new Set([...current, ...added]));
      setIgnored((current) => [...current, ...skipped]);
    } catch (error) {
      setErrors([`Não foi possível ler os arquivos: ${error instanceof Error ? error.message : "erro desconhecido"}`]);
    } finally {
      setProgress(null);
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const sources = filesFromDrop(event.dataTransfer);
    void importFiles(() => sources);
  }

  async function download(list: Nfe[]) {
    if (!list.length || busy) return;
    cancelRequested.current = false;
    setErrors([]);
    const failures: string[] = [];
    const stamp = new Date().toLocaleDateString("sv-SE");

    try {
      const merged = output === "unico" && list.length > 1 ? await createDocument(model, nfceOptions) : null;
      const files: Array<{ name: string; bytes: Uint8Array<ArrayBuffer> }> = [];
      const usedNames = new Map<string, number>();
      let drawn = 0;

      for (const [index, note] of list.entries()) {
        setProgress({ label: "Gerando DANFE", done: index, total: list.length });
        await nextFrame();
        if (cancelRequested.current) return;
        try {
          if (merged) {
            merged.add(note);
          } else {
            const base = fileName(note, nameMode, model);
            const repeated = usedNames.get(base.toLowerCase()) ?? 0;
            usedNames.set(base.toLowerCase(), repeated + 1);
            const name = repeated ? `${base}_${repeated + 1}` : base;
            files.push({ name: `${name}.pdf`, bytes: await buildPdf(note, name, model, nfceOptions) });
          }
          drawn += 1;
        } catch (error) {
          failures.push(`Nota ${note.number}: ${error instanceof Error ? error.message : "falha ao gerar o PDF"}`);
        }
      }

      if (!drawn) return;
      if (merged) saveBlob(new Blob([await merged.save(`DANFEs ${stamp}`)], { type: "application/pdf" }), `DANFEs_${stamp}.pdf`);
      else if (files.length === 1) saveBlob(new Blob([files[0].bytes], { type: "application/pdf" }), files[0].name);
      else saveBlob(createZip(files), `DANFEs_${stamp}.zip`);
    } catch (error) {
      failures.push(`Não foi possível concluir: ${error instanceof Error ? error.message : "erro desconhecido"}`);
    } finally {
      setErrors(failures);
      setProgress(null);
    }
  }

  async function preview(note: Nfe) {
    // A aba e aberta antes de gerar: depois do await o navegador bloquearia como pop-up.
    const tab = window.open("", "_blank");
    try {
      const bytes = await buildPdf(note, fileName(note, nameMode, model), model, nfceOptions);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (tab) tab.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 300_000);
      setErrors(tab ? [] : ["O navegador bloqueou a nova aba. Libere pop-ups ou use o botão de baixar."]);
    } catch (error) {
      tab?.close();
      setErrors([`Nota ${note.number}: ${error instanceof Error ? error.message : "falha ao gerar o PDF"}`]);
    }
  }

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  function toggleVisible() {
    setSelected((current) => {
      const next = new Set(current);
      visible.forEach((note) => (allVisibleSelected ? next.delete(note.key) : next.add(note.key)));
      return next;
    });
  }

  function clearAll() {
    setLoadedNotes([]);
    setCanceledKeys(new Set());
    setSelected(new Set());
    setIgnored([]);
    setErrors([]);
    setSearch("");
    setPage(1);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[0.8fr_1.2fr] lg:grid-rows-[auto_1fr] lg:items-start">
      <div>
        <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
          <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">1. Entrada</p>
          <h2 className="mt-4 text-2xl font-semibold text-white">Adicione as {modelLabels[model]}</h2>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`mt-5 rounded-2xl border border-dashed p-5 transition ${dragging ? "border-cyan-200 bg-cyan-300/15" : "border-white/20 bg-slate-950/45"}`}
          >
            <p className="text-center text-sm leading-6 text-slate-300">Arraste XMLs, pastas ou ZIPs para esta área</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" disabled={busy} onClick={() => fileInput.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-cyan-300/20 bg-cyan-300/10 px-4 py-4 text-sm font-semibold text-cyan-50 transition hover:bg-cyan-300/15 disabled:cursor-not-allowed disabled:opacity-50">
                <UploadCloud className="h-5 w-5" />
                XML ou ZIP
              </button>
              <button type="button" disabled={busy} onClick={() => folderInput.current?.click()} className="inline-flex items-center justify-center gap-2 rounded-2xl border border-orange-300/20 bg-orange-300/10 px-4 py-4 text-sm font-semibold text-orange-50 transition hover:bg-orange-300/15 disabled:cursor-not-allowed disabled:opacity-50">
                <FolderOpen className="h-5 w-5" />
                Pasta
              </button>
            </div>
          </div>
          {[fileInput, folderInput].map((ref, index) => (
            <input
              key={index}
              ref={ref}
              type="file"
              multiple
              className="hidden"
              aria-label={index ? "Selecionar pasta" : "Selecionar XML ou ZIP"}
              {...(index ? { webkitdirectory: "" } : { accept: ".xml,.zip" })}
              onChange={(event) => {
                const sources = event.target.files ? filesFromInput(event.target.files) : [];
                // Permite escolher o mesmo arquivo de novo.
                event.target.value = "";
                if (sources.length) void importFiles(() => sources);
              }}
            />
          ))}
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-200" />
            As notas são lidas e convertidas no seu navegador. Nada é enviado para o servidor.
          </p>
        </section>
      </div>

      <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">2. Conferência</p>
              <h2 className="mt-4 text-2xl font-semibold text-white">{notes.length ? `${notes.length} ${notes.length === 1 ? "nota pronta" : "notas prontas"}` : "Nenhuma nota ainda"}</h2>
            </div>
            {notes.length || ignored.length ? (
              <button type="button" disabled={busy} onClick={clearAll} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-slate-200 transition hover:bg-white/8 disabled:opacity-50">
                <Trash2 className="h-3.5 w-3.5" />
                Limpar lista
              </button>
            ) : null}
          </div>

          {notes.length ? (
            <>
              <div ref={listTop} className="mt-5 flex scroll-mt-4 flex-wrap items-center gap-3">
                <label className="flex min-w-56 flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/60 px-4 py-2.5">
                  <Search className="h-4 w-4 text-slate-400" />
                  <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} aria-label="Buscar nota" placeholder="Número, empresa, chave ou situação" className="w-full bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={allVisibleSelected} disabled={!visible.length} onChange={toggleVisible} className="h-4 w-4 accent-cyan-300" />
                  {search ? "Marcar encontradas" : "Marcar todas"} ({visible.length})
                </label>
              </div>

              <ul className="mt-4 space-y-2">
                {listPage.items.map((note) => (
                  <li key={note.key} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <input type="checkbox" aria-label={`Selecionar nota ${note.number}`} checked={selected.has(note.key)} onChange={() => toggle(note.key)} className="mt-1 h-4 w-4 shrink-0 accent-cyan-300" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">Nº {note.number} · série {note.series}</span>
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] ${statusTones[note.status]}`}>{statusLabels[note.status]}</span>
                        {note.homologation ? <span className="rounded-full border border-orange-300/30 bg-orange-300/10 px-2.5 py-0.5 text-[11px] text-orange-100">Homologação</span> : null}
                        {note.repaired ? <span title="O arquivo tinha caracteres inválidos, corrigidos só para a leitura" className="rounded-full border border-orange-300/30 bg-orange-300/10 px-2.5 py-0.5 text-[11px] text-orange-100">XML corrigido</span> : null}
                        {model === "65" && !qrCodeOf(note) ? <span title="O XML não traz o QR Code, que é obrigatório no DANFE NFC-e" className="rounded-full border border-orange-300/30 bg-orange-300/10 px-2.5 py-0.5 text-[11px] text-orange-100">Sem QR Code</span> : null}
                      </div>
                      <p className="mt-1.5 truncate text-sm text-slate-300" title={note.issuer}>{note.issuer}</p>
                      <p className="truncate text-xs leading-5 text-slate-400" title={note.recipient}>{model === "65" ? "Consumidor" : "Para"}: {note.recipient || (model === "65" ? "não identificado" : "não informado")}</p>
                      <p className="mt-1 text-xs text-slate-400">{dateBr(note.issuedAt)} · <span className="font-semibold text-slate-200">{money(note.total)}</span></p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" disabled={busy} title="Visualizar" aria-label={`Visualizar nota ${note.number}`} onClick={() => preview(note)} className="rounded-xl border border-white/10 bg-white/5 p-3 text-slate-200 transition hover:bg-white/10 disabled:opacity-50"><Eye className="h-4 w-4" /></button>
                      <button type="button" disabled={busy} title="Baixar esta nota" aria-label={`Baixar nota ${note.number}`} onClick={() => download([note])} className="rounded-xl border border-white/10 bg-white/5 p-3 text-slate-200 transition hover:bg-white/10 disabled:opacity-50"><Download className="h-4 w-4" /></button>
                    </div>
                  </li>
                ))}
                {!visible.length ? <li className="p-4 text-sm text-slate-400">Nenhuma nota encontrada para essa busca.</li> : null}
              </ul>
              <Paginacao
                total={visible.length}
                page={listPage.current}
                onChange={(next) => {
                  setPage(next);
                  listTop.current?.scrollIntoView({ block: "start" });
                }}
              />
            </>
          ) : (
            <p className="mt-4 text-sm leading-7 text-slate-300">Depois de adicionar os arquivos, as notas aparecem aqui para você conferir, visualizar e escolher quais baixar.</p>
          )}
        </section>

        {ignored.length ? (
          <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
            <p className="flex items-center gap-2 text-sm font-semibold text-orange-100"><AlertTriangle className="h-4 w-4" />Arquivos que não geram DANFE ({ignored.length})</p>
            <ul className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1 text-sm">
              {ignored.map((item, index) => (
                <li key={`${item.path}-${index}`}>
                  <p className="text-slate-200">{item.reason}</p>
                  <p className="break-all text-xs leading-5 text-slate-400">{item.path}</p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      <div className="lg:col-start-1 lg:row-start-2">
        <section className="surface-card rounded-[28px] border border-white/10 p-6 md:p-7">
          <p className="text-[11px] uppercase tracking-[0.26em] text-orange-200">3. Download</p>
          <h2 className="mt-4 text-2xl font-semibold text-white">Como você quer baixar?</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button type="button" aria-pressed={output === "separados"} disabled={busy} onClick={() => setOutput("separados")} className={optionClass(output === "separados")}>
              <span className="flex items-center gap-2"><FileArchive className="h-4 w-4" />Um PDF por nota</span>
              <span className="mt-1 block text-xs font-normal leading-5 text-slate-400">Várias notas saem juntas em um ZIP.</span>
            </button>
            <button type="button" aria-pressed={output === "unico"} disabled={busy} onClick={() => setOutput("unico")} className={optionClass(output === "unico")}>
              <span className="flex items-center gap-2"><FileText className="h-4 w-4" />PDF único</span>
              <span className="mt-1 block text-xs font-normal leading-5 text-slate-400">Todas em sequência, bom para imprimir.</span>
            </button>
          </div>

          {model === "65" ? (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm text-slate-300">
                Largura do papel
                <select value={nfceOptions.paper} disabled={busy} onChange={(event) => setNfceOptions((current) => ({ ...current, paper: event.target.value === "58" ? 58 : 80 }))} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-white">
                  <option value={80}>80 mm</option>
                  <option value={58}>58 mm</option>
                </select>
              </label>
              <label className="block text-sm text-slate-300">
                Conteúdo
                <select value={nfceOptions.summarized ? "resumido" : "completo"} disabled={busy} onChange={(event) => setNfceOptions((current) => ({ ...current, summarized: event.target.value === "resumido" }))} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-white">
                  <option value="completo">Completo, com itens</option>
                  <option value="resumido">Resumido, sem itens</option>
                </select>
              </label>
              {nfceOptions.summarized ? <p className="text-xs leading-5 text-slate-400 sm:col-span-2">O resumido só vale onde a legislação do estado permite e se o consumidor pedir.</p> : null}
            </div>
          ) : null}

          {output === "separados" ? (
            <label className="mt-5 block text-sm text-slate-300">
              Nome dos arquivos
              <select value={nameMode} disabled={busy} onChange={(event) => setNameMode(event.target.value as NameMode)} className="mt-2 w-full rounded-2xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-white">
                {nameModes.map((mode) => <option key={mode.id} value={mode.id}>{mode.label}</option>)}
              </select>
            </label>
          ) : null}

          {progress ? (
            <div className="mt-6 rounded-2xl border border-cyan-200/25 bg-slate-950/60 p-4" role="status">
              <div className="flex items-center justify-between gap-3 text-sm text-slate-200">
                <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin text-cyan-100" />{progress.label}{progress.total ? ` ${progress.done + 1} de ${progress.total}` : "..."}</span>
                {progress.label === "Gerando DANFE" ? (
                  <button type="button" onClick={() => { cancelRequested.current = true; }} className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white"><X className="h-3 w-3" />Cancelar</button>
                ) : null}
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-[linear-gradient(90deg,#67e8f9,#f97316)] transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 5}%` }} />
              </div>
            </div>
          ) : null}

          <button type="button" disabled={!chosen.length || busy} onClick={() => download(chosen)} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#67e8f9,#f97316)] px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_18px_44px_rgba(14,165,233,0.22)] transition-all duration-300 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45">
            <Download className="h-4 w-4" />
            Baixar selecionadas ({chosen.length})
          </button>
          <button type="button" disabled={!notes.length || busy} onClick={() => download(notes)} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-45">
            Baixar todas ({notes.length})
          </button>
          {errors.length ? (
            <div role="alert" className="mt-4 space-y-1 rounded-2xl border border-rose-300/30 bg-rose-300/10 p-4 text-sm leading-6 text-rose-100">
              {errors.map((error) => <p key={error}>{error}</p>)}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
