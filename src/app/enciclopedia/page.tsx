import type { Metadata } from "next";
import { AdSlot } from "@/components/AdSlot";
import { H2, SitePage } from "@/components/SitePage";
import { BIOMES, BUILDINGS, ERAS, PROJECTS, RESOURCES, TECHS, type BuildCategory, type ResourceId } from "@/sim";

export const metadata: Metadata = {
  title: "Enciclopédia",
  description: "Todas as construções, tecnologias, recursos, biomas e grandes projetos do POMO-CITY, com custos e requisitos.",
  alternates: { canonical: "/enciclopedia" },
};

const CATEGORIES: Record<BuildCategory, string> = {
  infra: "Infraestrutura",
  transport: "Transporte",
  energy: "Energia",
  water: "Água",
  services: "Serviços públicos",
  leisure: "Lazer",
  production: "Produção",
  storage: "Armazenagem",
  special: "Especiais",
};

const money = (n: number) => `$${n.toLocaleString("pt-BR")}`;

/** Página gerada a partir das próprias regras do jogo (src/sim): nunca fica desatualizada. */
export default function EncyclopediaPage() {
  const buildings = Object.values(BUILDINGS).filter((b) => b.buildable);
  const techs = Object.values(TECHS);
  return (
    <SitePage title="Enciclopédia do POMO-CITY">
      <p>
        Consulta rápida de tudo o que existe na cidade: {buildings.length} construções e {techs.length} tecnologias, além de
        recursos, biomas e grandes projetos. Os valores são os do próprio jogo.
      </p>
      <nav aria-label="Seções" className="flex flex-wrap gap-4">
        <a className="underline" href="#recursos">Recursos</a>
        <a className="underline" href="#biomas">Biomas</a>
        <a className="underline" href="#construcoes">Construções</a>
        <a className="underline" href="#tecnologias">Tecnologias</a>
        <a className="underline" href="#projetos">Grandes projetos</a>
      </nav>

      <H2 id="recursos">Recursos</H2>
      <dl className="space-y-2">
        {Object.values(RESOURCES).map((r) => (
          <div key={r.name}>
            <dt className="font-bold">
              {r.icon} {r.name}
            </dt>
            <dd>{r.use}</dd>
          </div>
        ))}
      </dl>

      <H2 id="biomas">Biomas</H2>
      <p>
        A região escolhida na fundação define o bioma, e cada bioma favorece matérias-primas diferentes. O número multiplica a
        produção: 1,5 rende 50% a mais.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-center text-xs">
          <thead>
            <tr>
              <th className="border border-zinc-600 p-2 text-left">Bioma</th>
              {(["food", "wood", "ore"] as ResourceId[]).map((r) => (
                <th key={r} className="border border-zinc-600 p-2">
                  {RESOURCES[r].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.values(BIOMES).map((b) => (
              <tr key={b.name}>
                <th className="border border-zinc-600 p-2 text-left">{b.name}</th>
                {(["food", "wood", "ore"] as ResourceId[]).map((r) => (
                  <td key={r} className="border border-zinc-600 p-2">
                    ×{b.yield[r].toLocaleString("pt-BR")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <AdSlot placement="guide" className="py-6" />

      <H2 id="construcoes">Construções</H2>
      {(Object.keys(CATEGORIES) as BuildCategory[]).map((cat) => {
        const list = buildings.filter((b) => b.category === cat);
        if (!list.length) return null;
        return (
          <section key={cat} className="space-y-2">
            <h3 className="font-bold">{CATEGORIES[cat]}</h3>
            <dl className="space-y-2">
              {list.map((b) => {
                const req = [
                  b.requires?.year && `a partir de ${b.requires.year}`,
                  b.requires?.population && `${b.requires.population} habitantes`,
                  b.requires?.tech && `tecnologia ${TECHS[b.requires.tech]?.name ?? b.requires.tech}`,
                ].filter(Boolean);
                return (
                  <div key={b.name}>
                    <dt className="font-semibold text-amber-200">{b.name}</dt>
                    <dd>
                      {b.description}{" "}
                      <span className="text-zinc-400">
                        Custa {money(b.cost)}, manutenção de {money(b.upkeep)} por ciclo{req.length > 0 && `. Requer: ${req.join(", ")}`}.
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}

      <H2 id="tecnologias">Tecnologias</H2>
      {ERAS.map((era) => (
        <section key={era.id} className="space-y-2">
          <h3 className="font-bold">
            {era.name} (desde {era.from})
          </h3>
          <dl className="space-y-2">
            {techs
              .filter((t) => t.era === era.id)
              .map((t) => (
                <div key={t.name}>
                  <dt className="font-semibold text-amber-200">
                    {t.name} ({t.year})
                  </dt>
                  <dd>
                    {t.description}{" "}
                    <span className="text-zinc-400">
                      {t.cost} pontos de pesquisa
                      {t.requires.length > 0 && `. Depende de: ${t.requires.map((id) => TECHS[id]?.name ?? id).join(", ")}`}.
                    </span>
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}

      <H2 id="projetos">Grandes projetos</H2>
      <p>Obras coletivas pagas aos poucos, com bônus permanente quando inauguradas. Os custos são os da dificuldade média.</p>
      <dl className="space-y-2">
        {Object.values(PROJECTS).map((p) => (
          <div key={p.name}>
            <dt className="font-semibold text-amber-200">{p.name}</dt>
            <dd>
              {p.description}{" "}
              <span className="text-zinc-400">
                Custa {money(p.cost)}, a partir de {p.year} e com {p.population} habitantes.
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </SitePage>
  );
}
