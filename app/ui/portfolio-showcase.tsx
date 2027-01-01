import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Binary,
  BriefcaseBusiness,
  Calculator,
  ChartColumn,
  Code2,
  Cpu,
  Database,
  FileSpreadsheet,
  Linkedin,
  Network,
  ReceiptText,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { baseHref, ferramentas } from "../produtos/ferramentas-ageis/ferramentas";

const linkedinUrl = "https://www.linkedin.com/in/edinaldo-pedro";
const nfseGooUrl = "https://nfsegoo.eepy.com.br/";

const navigation = [
  { label: "Produtos", href: "#produtos" },
  { label: "Atuação", href: "#atuacao" },
  { label: "Contato", href: "#contato" },
];

const background = [
  {
    icon: BriefcaseBusiness,
    title: "Rotina contábil",
    description: "Trabalho em uma contabilidade e conheço de perto as demandas fiscais e administrativas.",
  },
  {
    icon: Network,
    title: "Redes e manutenção",
    description: "Tenho base em infraestrutura, suporte técnico e redes de computadores.",
  },
  {
    icon: Code2,
    title: "Desenvolvimento",
    description: "Crio automações, ferramentas e produtos a partir de necessidades reais.",
  },
];

const services = [
  {
    icon: Workflow,
    title: "Automação de tarefas",
    description: "Ferramentas que reduzem o trabalho manual e repetitivo nas rotinas fiscal e administrativa.",
  },
  {
    icon: ChartColumn,
    title: "Melhoria de processos",
    description: "Organização das etapas do dia a dia para a operação ficar mais clara e fácil de acompanhar.",
  },
  {
    icon: Wrench,
    title: "Suporte e infraestrutura",
    description: "Apoio em redes, manutenção e suporte técnico para manter a empresa funcionando.",
  },
];

const rainIcons: LucideIcon[] = [Database, Calculator, Cpu, Network, Binary, FileSpreadsheet, ReceiptText, ChartColumn];

const rainItems = Array.from({ length: 24 }, (_, index) => ({
  id: `rain-icon-${index}`,
  icon: rainIcons[index % rainIcons.length],
  tone: index % 5 === 0 ? "warm" : index % 3 === 0 ? "bright" : "soft",
  style: {
    left: `${(index * 17 + 5) % 100}%`,
    animationDelay: `${(index % 10) * -2.1}s`,
    animationDuration: `${14 + (index % 6) * 1.7}s`,
    opacity: 0.13 + (index % 4) * 0.04,
    width: `${0.78 + (index % 5) * 0.12}rem`,
    height: `${0.78 + (index % 5) * 0.12}rem`,
    "--symbol-drift": `${((index % 7) - 3) * 12}px`,
  } as CSSProperties,
}));

const primaryButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#67e8f9,#f97316)] px-6 py-3 text-sm font-semibold text-slate-950 shadow-[0_18px_44px_rgba(14,165,233,0.22)] transition-transform duration-300 hover:-translate-y-0.5";
const secondaryButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-white/12 bg-white/6 px-6 py-3 text-sm font-semibold text-slate-100 transition-colors duration-300 hover:border-cyan-300/35 hover:bg-white/10";
const card = "surface-card rounded-[28px] border border-white/10 p-6 md:p-8";

function ExternalLink({ href, className, children }: { href: string; className: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className}>
      {children}
      <span className="sr-only"> (abre em nova aba)</span>
    </a>
  );
}

function CardIcon({ icon: Icon, warm = false }: { icon: LucideIcon; warm?: boolean }) {
  return (
    <span className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${warm ? "bg-orange-400/12 text-orange-200" : "bg-cyan-300/12 text-cyan-200"}`}>
      <Icon className="h-5 w-5" aria-hidden="true" />
    </span>
  );
}

function SectionTitle({ id, title, description }: { id: string; title: string; description: string }) {
  return (
    <div className="max-w-3xl">
      <h2 id={id} className="text-3xl font-semibold leading-tight text-white md:text-4xl">{title}</h2>
      <p className="mt-4 text-base leading-7 text-slate-300">{description}</p>
    </div>
  );
}

export default function PortfolioShowcase() {
  return (
    <div className="portfolio relative isolate overflow-clip">
      <div aria-hidden="true">
        <div className="symbol-rain pointer-events-none fixed inset-0 overflow-hidden">
          {rainItems.map(({ id, icon: Icon, tone, style }) => (
            <span key={id} className={`symbol-rain__item symbol-rain__item--${tone}`} style={style}>
              <Icon className="h-full w-full" strokeWidth={1.7} />
            </span>
          ))}
        </div>
        <div className="hero-grid pointer-events-none absolute inset-0 opacity-60" />
        <div className="hero-orb hero-orb-left pointer-events-none absolute left-[-8rem] top-16" />
        <div className="hero-orb hero-orb-right pointer-events-none absolute right-[-10rem] top-[20rem]" />
      </div>

      <header className="sticky top-0 z-50 border-b border-white/6 bg-slate-950/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:px-10">
          <a href="#topo" className="inline-flex items-center gap-3 py-3 text-base font-semibold text-white">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-300 shadow-[0_0_16px_rgba(103,232,249,0.9)]" aria-hidden="true" />
            eepy
          </a>
          <nav aria-label="Seções da página" className="flex items-center text-sm text-slate-300 sm:gap-3">
            {navigation.map((item) => (
              <a key={item.href} href={item.href} className="px-2 py-3 transition-colors duration-300 hover:text-white sm:px-3">{item.label}</a>
            ))}
          </nav>
        </div>
      </header>

      <main id="topo" className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10">
        <section className="grid items-center gap-12 py-14 md:py-20 lg:min-h-[calc(100vh-64px)] lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="text-base font-semibold text-cyan-200">Edinaldo Pedro, analista pleno e desenvolvedor</p>
            <h1 className="mt-5 max-w-3xl text-4xl font-semibold leading-[1.1] text-white sm:text-5xl lg:text-6xl">
              Tecnologia feita por quem vive a rotina fiscal
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-8 text-slate-300 sm:text-lg">
              Uno a experiência em contabilidade ao desenvolvimento para criar automações, melhorar processos e construir produtos que simplificam o trabalho das empresas.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <a href="#produtos" className={primaryButton}>
                Conhecer os produtos
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <ExternalLink href={linkedinUrl} className={secondaryButton}>
                <Linkedin className="h-4 w-4" aria-hidden="true" />
                Ver LinkedIn
              </ExternalLink>
            </div>
          </div>

          <div className={card}>
            <h2 className="text-xl font-semibold text-white">Minha experiência</h2>
            <ul className="mt-2 divide-y divide-white/10">
              {background.map((item) => (
                <li key={item.title} className="flex items-start gap-4 py-5 last:pb-0">
                  <CardIcon icon={item.icon} />
                  <div>
                    <h3 className="text-base font-semibold text-white">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-300">{item.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="produtos" aria-labelledby="titulo-produtos" className="scroll-mt-16 py-14 md:py-20">
          <SectionTitle id="titulo-produtos" title="Produtos que você pode usar agora" description="Cada um nasceu de uma dificuldade que encontrei no dia a dia fiscal." />
          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <article className={`${card} flex flex-col`}>
              <div className="flex items-center gap-4">
                <CardIcon icon={ReceiptText} warm />
                <h3 className="text-2xl font-semibold text-white">NFSe Goo</h3>
              </div>
              <p className="mt-5 text-base leading-7 text-slate-300">
                Plataforma para emitir e organizar NFS-e em um fluxo guiado, feita para prestadores, empresas e contadores.
              </p>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-slate-200">
                {["Emissão, acompanhamento e cancelamento de notas", "Clientes e certificado A1 no mesmo lugar", "PDF e XML disponíveis para baixar"].map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-8">
                <ExternalLink href={nfseGooUrl} className={`${primaryButton} w-full`}>
                  Acessar o NFSe Goo
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </ExternalLink>
              </div>
            </article>

            <article className={`${card} flex flex-col`}>
              <div className="flex items-center gap-4">
                <CardIcon icon={Calculator} warm />
                <h3 className="text-2xl font-semibold text-white">Linha Ágil</h3>
              </div>
              <p className="mt-5 text-base leading-7 text-slate-300">Ferramentas fiscais para usar direto no navegador, sem instalar nada.</p>
              <ul className="mt-3 divide-y divide-white/10 text-sm">
                {ferramentas.map((tool) => (
                  <li key={tool.href}>
                    <Link href={tool.href} className="group flex items-center justify-between gap-4 py-3 text-slate-200 hover:text-white">
                      {tool.title}
                      <ArrowRight className="h-4 w-4 shrink-0 text-cyan-200 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-8">
                <Link href={baseHref} className={`${primaryButton} w-full`}>
                  Acessar a Linha Ágil
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </section>

        <section id="atuacao" aria-labelledby="titulo-atuacao" className="scroll-mt-16 py-14 md:py-20">
          <SectionTitle id="titulo-atuacao" title="Como posso ajudar sua empresa" description="Também presto serviços para empresas que querem ganhar tempo e organizar melhor a operação." />
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {services.map((service) => (
              <article key={service.title} className={card}>
                <CardIcon icon={service.icon} />
                <h3 className="mt-5 text-xl font-semibold text-white">{service.title}</h3>
                <p className="mt-3 text-sm leading-7 text-slate-300">{service.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="contato" aria-labelledby="titulo-contato" className="scroll-mt-16 pb-20 pt-6 md:pb-28">
          <div className={`${card} flex flex-col gap-8 md:flex-row md:items-center md:justify-between md:p-10`}>
            <SectionTitle id="titulo-contato" title="Tem um processo travando a rotina?" description="Me conte o que acontece hoje e o que você gostaria de melhorar. Podemos conversar pelo LinkedIn." />
            <ExternalLink href={linkedinUrl} className={`${primaryButton} shrink-0`}>
              <Linkedin className="h-4 w-4" aria-hidden="true" />
              Conversar no LinkedIn
            </ExternalLink>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/8">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-slate-400 sm:px-6 lg:px-10">
          <p>© {new Date().getFullYear()} eepy, por Edinaldo Pedro</p>
          <a href="#topo" className="py-2 text-slate-200 hover:text-white">Voltar ao topo</a>
        </div>
      </footer>
    </div>
  );
}
