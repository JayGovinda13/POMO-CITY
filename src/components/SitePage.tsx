import Link from "next/link";
import { PAGES } from "@/lib/site";
import { CREDITS } from "@/lib/credits";

export function SiteLinks() {
  return (
    <nav aria-label="Páginas do site" className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs">
      {PAGES.map((p) => (
        <Link key={p.href} className="underline" href={p.href}>
          {p.label}
        </Link>
      ))}
    </nav>
  );
}

export function H2({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <h2 id={id} className="pt-3 text-base font-bold text-amber-300">
      {children}
    </h2>
  );
}

/** Moldura das páginas de texto (renderizadas no servidor). */
export function SitePage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl p-4 text-sm leading-relaxed sm:p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b-2 border-zinc-700 pb-3">
        <Link href="/" className="font-bold tracking-[0.2em] text-amber-300">
          POMO-CITY
        </Link>
        <Link href="/" className="retro-button retro-button-primary px-3 py-1">
          ▶ Jogar
        </Link>
      </header>
      <main className="space-y-4">
        <h1 className="text-xl font-bold text-amber-300">{title}</h1>
        {children}
      </main>
      <footer className="mt-10 space-y-3 border-t-2 border-zinc-700 pt-4 text-center">
        <SiteLinks />
        <p className="text-[11px] text-zinc-400">{CREDITS}</p>
      </footer>
    </div>
  );
}
