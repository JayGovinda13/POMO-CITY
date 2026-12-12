"use client";

import { useMemo, useState } from "react";
import {
  ORDINANCE_POLITICS,
  PARTIES,
  type PartyId,
  BOND_VALUE,
  DEFAULT_TAX,
  DEPARTMENT_NAMES,
  DEPARTMENTS,
  MAX_LAND_TAX,
  MAX_TAX,
  ORDINANCES,
  ORDINANCE_IDS,
  ZONES,
  annualInterest,
  cityValue,
  creditRating,
  debtOf,
  resolveCycle,
  yearOfCycle,
  type CityState,
  type CycleReport,
  type OrdinanceId,
  type ZoneKind,
  INSURANCE_WAITING,
  PLANS,
  cityValue as valueOfCity,
  waitingLeft,
  type InsurancePlan,
} from "@/sim";
import { MIN_CONTRIBUTION, PROJECTS, PROJECT_IDS, invested, isDone, projectCost, projectLock, type ProjectId } from "@/sim";
import { useGame } from "@/store/game";
import { Bank, Xmark } from "./icons";

type Tab = "impostos" | "decretos" | "projetos" | "titulos" | "seguro" | "caixa";

/** Botão "Orçamento" na barra superior. */
export function BudgetButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="retro-button" onClick={() => setOpen(true)} title="Orçamento" aria-label="Orçamento">
        <Bank />
      </button>
      {open && <BudgetModal onClose={() => setOpen(false)} />}
    </>
  );
}

function BudgetModal({ onClose }: { onClose: () => void }) {
  const city = useGame((s) => s.city);
  const [tab, setTab] = useState<Tab>("impostos");
  if (!city) return null;
  const tabs: { id: Tab; label: string }[] = [
    { id: "impostos", label: "Impostos e verbas" },
    { id: "decretos", label: "Decretos" },
    { id: "projetos", label: "Projetos" },
    { id: "titulos", label: "Títulos" },
    { id: "seguro", label: "Seguro" },
    { id: "caixa", label: "Livro-caixa" },
  ];
  return (
    <div className="pointer-events-auto fixed inset-0 z-10 flex items-center justify-center bg-black/60 p-3">
      <section className="retro-panel flex max-h-[90dvh] w-full max-w-2xl flex-col text-xs">
        <header className="retro-title flex">
          Orçamento da prefeitura — caixa ${city.money}
          <button type="button" className="ml-auto" aria-label="Fechar" onClick={onClose}>
            <Xmark />
          </button>
        </header>
        <div className="flex flex-wrap gap-1 p-2">
          {tabs.map((t) => (
            <button key={t.id} type="button" className={`retro-button ${tab === t.id ? "retro-button-active" : ""}`} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 overflow-y-auto p-3">
          {tab === "impostos" && <TaxesTab city={city} />}
          {tab === "decretos" && <OrdinancesTab city={city} />}
          {tab === "projetos" && <ProjectsTab city={city} />}
          {tab === "titulos" && <BondsTab city={city} />}
          {tab === "seguro" && <InsuranceTab city={city} />}
          {tab === "caixa" && <LedgerTab city={city} />}
        </div>
      </section>
    </div>
  );
}

const locked = () => useGame.getState().phase === "focus";

function Slider({ label, value, min, max, step, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-28 shrink-0 sm:w-44">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1" />
      <span className="w-10 text-right tabular-nums">{value}%</span>
      {hint && <span className="hidden w-28 text-zinc-400 sm:inline">{hint}</span>}
    </label>
  );
}

function TaxesTab({ city }: { city: CityState }) {
  const [taxes, setTaxes] = useState(city.taxes);
  const [funding, setFunding] = useState(city.funding);
  const [landTax, setLandTax] = useState(city.landTax ?? 0);
  const dirty = JSON.stringify(taxes) !== JSON.stringify(city.taxes) || JSON.stringify(funding) !== JSON.stringify(city.funding) || landTax !== (city.landTax ?? 0);
  const worn = city.buildings.filter((b) => b.type === "road" && (b.condition ?? 100) < 100).length;
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-zinc-400">Impostos por zona (padrão {DEFAULT_TAX}%)</h3>
        {(["R", "C", "I"] as ZoneKind[]).map((k) => (
          <Slider
            key={k}
            label={ZONES[k].name}
            value={taxes[k]}
            min={0}
            max={MAX_TAX}
            step={1}
            onChange={(v) => setTaxes({ ...taxes, [k]: v })}
            hint={taxes[k] > DEFAULT_TAX ? "↓ demanda" : taxes[k] < DEFAULT_TAX ? "↑ demanda" : ""}
          />
        ))}
        <p className="text-zinc-500">Imposto alto arrecada mais, mas espanta moradores, comércio ou indústria.</p>
      </div>
      <div className="space-y-1">
        <h3 className="text-zinc-400">Renda do solo (IPTU)</h3>
        <Slider label="IPTU sobre o valor da terra" value={landTax} min={0} max={MAX_LAND_TAX} step={1} onChange={setLandTax} hint={landTax > 2 ? "↑ aluguel" : ""} />
        <p className="text-zinc-500">
          Quem é dono da terra cobra renda de quem mora nela: bairros valorizados rendem mais. Acima de 2% o aluguel pesa, a demanda
          residencial cai e os moradores de baixa renda ficam tristes (decreto Habitação popular alivia).
        </p>
      </div>
      <div className="space-y-1">
        <h3 className="text-zinc-400">Verba dos departamentos</h3>
        {DEPARTMENTS.map((d) => (
          <Slider key={d} label={DEPARTMENT_NAMES[d]} value={funding[d]} min={0} max={100} step={10} onChange={(v) => setFunding({ ...funding, [d]: v })} />
        ))}
        <p className="text-zinc-500">
          Verba menor reduz a manutenção paga. Estradas sem verba se desgastam e, danificadas, deixam de conectar; usinas geram
          menos. {worn > 0 && <span className="text-amber-300">{worn} trecho(s) de estrada com desgaste.</span>}
        </p>
      </div>
      <button
        type="button"
        className="retro-button retro-button-primary"
        disabled={!dirty || locked()}
        onClick={() => useGame.getState().queue({ type: "budget", taxes, funding, landTax })}
      >
        Aplicar (vale a partir do próximo ciclo)
      </button>
    </div>
  );
}

/** Grandes projetos: obras coletivas pagas aos poucos, com bônus permanente ao inaugurar. */
function ProjectsTab({ city }: { city: CityState }) {
  return (
    <div className="space-y-2">
      <p className="text-zinc-400">
        Invista o caixa que sobra em obras da cidade inteira. O dinheiro sai na hora; quando o projeto está pago por inteiro, ele é
        inaugurado no fim do próximo foco e o bônus vale para sempre.
      </p>
      <ul className="space-y-1">
        {PROJECT_IDS.map((id) => (
          <ProjectRow key={id} id={id} city={city} />
        ))}
      </ul>
    </div>
  );
}

function ProjectRow({ id, city }: { id: ProjectId; city: CityState }) {
  const def = PROJECTS[id];
  const cost = projectCost(city, id);
  const paid = invested(city, id);
  const left = cost - paid;
  const done = isDone(city, id);
  const lock = projectLock(city, id);
  const steps = [...new Set([MIN_CONTRIBUTION * 5, MIN_CONTRIBUTION * 10, left].filter((v) => v > 0 && v <= left))].sort((a, b) => a - b);
  return (
    <li className={`border-2 p-1 ${done ? "border-emerald-700" : "border-zinc-700"}`}>
      <div className="flex items-start gap-2">
        <span className="flex-1">
          <strong>{def.name}</strong>
          {done && <span className="ml-1 text-emerald-300">inaugurado</span>}
          <span className="block text-zinc-400">{def.description}</span>
        </span>
        <span className="whitespace-nowrap text-zinc-300">
          ${paid} / ${cost}
        </span>
      </div>
      {!done && (
        <div className="mt-1 h-1.5 w-full bg-zinc-800">
          <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (paid / cost) * 100)}%` }} />
        </div>
      )}
      {!done && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {lock ? (
            <span className="text-zinc-500">{lock}</span>
          ) : (
            steps.map((v) => (
              <button
                key={v}
                type="button"
                className="retro-button"
                disabled={locked() || v > city.money}
                onClick={() => useGame.getState().queue({ type: "project", id, amount: v })}
              >
                {v === left ? `Pagar o resto ($${v})` : `Investir $${v}`}
              </button>
            ))
          )}
        </div>
      )}
    </li>
  );
}

function OrdinancesTab({ city }: { city: CityState }) {
  const groups = [...new Set(ORDINANCE_IDS.map((id) => ORDINANCES[id].category))];
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <div key={g}>
          <h3 className="mb-1 text-zinc-400">{g}</h3>
          <ul className="space-y-1">
            {ORDINANCE_IDS.filter((id) => ORDINANCES[id].category === g).map((id) => (
              <OrdinanceRow key={id} id={id} city={city} />
            ))}
          </ul>
        </div>
      ))}
      <p className="text-zinc-500">Valores estimados por ciclo para a cidade de hoje; crescem com a população.</p>
      <p className="text-zinc-500">Cada decreto tem um partido que o defende: assinar dá prestígio a ele e tira dos adversários; revogar faz o contrário. O prestígio e os decretos em vigor pesam na próxima eleição da Câmara.</p>
    </div>
  );
}

function OrdinanceRow({ id, city }: { id: OrdinanceId; city: CityState }) {
  const def = ORDINANCES[id];
  const active = city.ordinances[id] !== undefined;
  const money = def.money(city);
  const pol = ORDINANCE_POLITICS[id];
  return (
    <li className="flex items-start gap-2 border-2 border-zinc-700 p-1">
      <input
        type="checkbox"
        className="mt-0.5"
        checked={active}
        disabled={locked()}
        aria-label={def.name}
        onChange={(e) => useGame.getState().queue({ type: "ordinance", id, active: e.target.checked })}
      />
      <span className="flex-1">
        <strong>{def.name}</strong>
        <span className="block text-zinc-400">{def.description}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
          {active ? "Revogar" : "Assinar"}:
          <PartyChip party={pol.party} sign={active ? -1 : 1} />
          {(pol.foes ?? []).map((f) => (
            <PartyChip key={f} party={f} sign={active ? 1 : -1} />
          ))}
          <span className="hidden sm:inline">(prestígio na eleição)</span>
        </span>
      </span>
      <span className={money >= 0 ? "text-emerald-300" : "text-red-300"}>
        {money >= 0 ? "+" : "−"}${Math.abs(money)}/ciclo
      </span>
    </li>
  );
}

function PartyChip({ party, sign }: { party: PartyId; sign: 1 | -1 }) {
  return (
    <span className="inline-flex items-center gap-0.5 border border-zinc-600 px-1" title={PARTIES[party].name}>
      <span className="inline-block h-2 w-2" style={{ background: PARTIES[party].color }} />
      {PARTIES[party].short} <span className={sign > 0 ? "text-emerald-300" : "text-red-300"}>{sign > 0 ? "+1" : "−1"}</span>
    </span>
  );
}

function BondsTab({ city }: { city: CityState }) {
  const credit = creditRating(city);
  return (
    <div className="space-y-2">
      <p>
        Rating de crédito: <strong className="text-sm">{credit.rating}</strong> · valor da cidade ${cityValue(city)} · dívida ${debtOf(city)}
      </p>
      <p className="text-zinc-400">
        Cada título rende ${BOND_VALUE} na hora. Juros de {(credit.rate * 100).toFixed(0)}% ao ano para um título novo, cobrados no fim
        de cada ano (a cada 4 ciclos). Quanto mais dívida em relação ao valor da cidade, pior o rating e mais caros os juros.
      </p>
      {city.bonds.length > 0 && (
        <table className="w-full text-left">
          <thead className="text-zinc-400">
            <tr>
              <th className="font-normal">Título</th>
              <th className="font-normal">Valor</th>
              <th className="font-normal">Juros/ano</th>
              <th className="font-normal">Emitido em</th>
            </tr>
          </thead>
          <tbody>
            {city.bonds.map((b) => (
              <tr key={b.id}>
                <td>#{b.id}</td>
                <td>${b.principal}</td>
                <td>{(b.rate * 100).toFixed(0)}%</td>
                <td>{yearOfCycle(b.issuedCycle + (city.calendarOffset ?? 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p>Juros do próximo ano: ${annualInterest(city)}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="retro-button retro-button-primary"
          disabled={locked() || city.bonds.length >= credit.maxBonds}
          onClick={() => useGame.getState().queue({ type: "bond", action: "issue" })}
        >
          Emitir título (+${BOND_VALUE})
        </button>
        <button
          type="button"
          className="retro-button"
          disabled={locked() || !city.bonds.length || city.money < (city.bonds[0]?.principal ?? Infinity)}
          onClick={() => useGame.getState().queue({ type: "bond", action: "repay" })}
        >
          Quitar o mais antigo
        </button>
      </div>
      {city.bonds.length >= credit.maxBonds && <p className="text-amber-300">Com rating {credit.rating}, o banco não empresta mais.</p>}
    </div>
  );
}

const FIN_ROWS: { key: keyof CycleReport["finance"]; label: string; sign: 1 | -1 }[] = [
  { key: "taxR", label: "Impostos residenciais", sign: 1 },
  { key: "taxC", label: "Impostos comerciais", sign: 1 },
  { key: "taxI", label: "Impostos industriais", sign: 1 },
  { key: "landTax", label: "IPTU (renda do solo)", sign: 1 },
  { key: "ordinanceRevenue", label: "Decretos (receita)", sign: 1 },
  { key: "sales", label: "Vendas ao mercado", sign: 1 },
  { key: "upkeepTransport", label: "Manutenção: transportes", sign: -1 },
  { key: "upkeepEnergy", label: "Manutenção: energia", sign: -1 },
  { key: "upkeepServices", label: "Manutenção: serviços", sign: -1 },
  { key: "upkeepOther", label: "Manutenção: outros", sign: -1 },
  { key: "upkeepAdmin", label: "Administração (cresce com a cidade)", sign: -1 },
  { key: "business", label: "Negócios próprios (empreendedores e cooperativas)", sign: 1 },
  { key: "events", label: "Eventos (mecenas, festival, prêmios)", sign: 1 },
  { key: "ordinanceCost", label: "Decretos (custo)", sign: -1 },
  { key: "imports", label: "Compras automáticas", sign: -1 },
  { key: "interest", label: "Juros dos títulos", sign: -1 },
  { key: "insurance", label: "Seguro (prêmio)", sign: -1 },
  { key: "storage", label: "Armazenagem (estoque parado)", sign: -1 },
  { key: "pension", label: "Previdência (déficit e subsídio)", sign: -1 },
  { key: "laws", label: "Leis municipais (verbas e receitas)", sign: -1 },
];

function LedgerTab({ city }: { city: CityState }) {
  const last = useGame((s) => s.lastReport);
  // A simulação é determinística: a projeção é o próprio próximo ciclo, simulado com a cidade de agora.
  const projection = useMemo(() => resolveCycle(city, Date.now()).report, [city]);
  const cols = [
    { title: "Último ciclo", r: last },
    { title: "Próximo ciclo (projeção)", r: projection },
  ];
  return (
    <div className="space-y-2">
      <table className="w-full text-right">
        <thead className="text-zinc-400">
          <tr>
            <th className="text-left font-normal">Categoria</th>
            {cols.map((c) => (
              <th key={c.title} className="font-normal">
                {c.title}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FIN_ROWS.map((row) => (
            <tr key={row.key}>
              <td className="text-left">{row.label}</td>
              {cols.map((c) => {
                const v = c.r?.finance?.[row.key] ?? 0;
                // Valor com sinal: as leis podem render (custo negativo) ou custar.
                const signed = row.sign * v;
                return (
                  <td key={c.title} className={v ? (signed > 0 ? "text-emerald-300" : "text-red-300") : "text-zinc-600"}>
                    {c.r ? `${signed >= 0 ? "+" : "−"}$${Math.abs(v)}` : "—"}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className="border-t border-zinc-600 font-bold">
            <td className="text-left">Saldo</td>
            {cols.map((c) => (
              <td key={c.title} className={(c.r?.netMoney ?? 0) >= 0 ? "text-emerald-300" : "text-red-300"}>
                {c.r ? `${c.r.netMoney >= 0 ? "+" : ""}$${c.r.netMoney}` : "—"}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="text-zinc-500">
        A projeção é exata se nada mudar até o fim do próximo ciclo (obras, políticas e decretos pendentes já entram nela).
      </p>
    </div>
  );
}

function InsuranceTab({ city }: { city: CityState }) {
  const policy = city.insurance;
  const left = waitingLeft(city);
  const estimate = (plan: Exclude<InsurancePlan, "none">) =>
    Math.max(1, Math.ceil(valueOfCity(city) * PLANS[plan].rate * policy.bonusMalus));
  return (
    <div className="space-y-2">
      <p className="text-zinc-400">
        Abandonar um foco ou fechar o jogo sem o menu causa desastres. O seguro paga parte do prejuízo — mas só depois de{" "}
        {INSURANCE_WAITING} ciclos concluídos desde a contratação (carência). Trocar de plano reinicia a carência.
      </p>
      <p>
        Situação:{" "}
        {policy.plan === "none" ? (
          <strong className="text-red-300">sem seguro</strong>
        ) : (
          <>
            <strong>{PLANS[policy.plan].name}</strong> —{" "}
            {left > 0 ? <span className="text-amber-300">carência: faltam {left} ciclo(s)</span> : <span className="text-emerald-300">cobrindo</span>}
          </>
        )}{" "}
        · bônus/malus ×{policy.bonusMalus.toFixed(2)}
      </p>
      <ul className="space-y-1">
        {(Object.keys(PLANS) as Exclude<InsurancePlan, "none">[]).map((plan) => (
          <li key={plan} className={`flex items-center gap-2 border-2 p-1 ${policy.plan === plan ? "border-amber-400" : "border-zinc-700"}`}>
            <span className="flex-1">
              <strong>{PLANS[plan].name}</strong>
              <span className="block text-zinc-400">{PLANS[plan].description}</span>
            </span>
            <span className="text-red-300">~${estimate(plan)}/ciclo</span>
            <button
              type="button"
              className="retro-button"
              disabled={locked() || policy.plan === plan}
              onClick={() => useGame.getState().queue({ type: "insurance", plan })}
            >
              {policy.plan === plan ? "Atual" : "Contratar"}
            </button>
          </li>
        ))}
      </ul>
      {policy.plan !== "none" && (
        <button type="button" className="retro-button" disabled={locked()} onClick={() => useGame.getState().queue({ type: "insurance", plan: "none" })}>
          Cancelar seguro
        </button>
      )}
      <p className="text-zinc-500">
        O prêmio cai a cada ano sem sinistro (mais ainda com sequências longas de foco) e sobe depois de cada indenização. Sem
        dinheiro para o prêmio, a apólice é cancelada.
      </p>
    </div>
  );
}
