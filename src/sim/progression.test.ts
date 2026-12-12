import { describe, expect, it } from "vitest";
import {
  DAILY_GOAL,
  PROJECTS,
  applyCommand,
  createCity,
  currentDayStreak,
  invested,
  isDone,
  prevDayKey,
  projectCost,
  resolveCycle,
  techMods,
  utcDayKey,
  type CityState,
} from "@/sim";

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 10, 11, 15); // meio-dia em Brasília

/** Conclui `n` ciclos seguidos a partir de `t`, com 30 min entre eles. */
function cycles(s: CityState, t: number, n: number): CityState {
  for (let i = 0; i < n; i++) s = resolveCycle(s, t + i * 30 * 60_000).state;
  return s;
}

describe("constância de dias", () => {
  it("bater a meta em dias seguidos soma; pular um dia zera", () => {
    let s = createCity(1, T0);
    s = cycles(s, T0, DAILY_GOAL);
    expect(s.dayStreak).toBe(1);
    s = cycles(s, T0 + DAY, DAILY_GOAL);
    expect(s.dayStreak).toBe(2);
    expect(currentDayStreak(s, utcDayKey(T0 + DAY))).toBe(2);
    // Pulou um dia: o primeiro ciclo do dia seguinte zera e a meta recomeça de 1.
    s = cycles(s, T0 + 3 * DAY, 1);
    expect(s.dayStreak).toBe(0);
    s = cycles(s, T0 + 3 * DAY + 60 * 60_000, DAILY_GOAL - 1);
    expect(s.dayStreak).toBe(1);
    expect(s.bestDayStreak).toBe(2);
  });

  it("menos que a meta não conta, e a constância rende pesquisa", () => {
    let s = createCity(1, T0);
    s = cycles(s, T0, DAILY_GOAL - 1);
    expect(s.dayStreak ?? 0).toBe(0);
    const base = techMods(s).research;
    s = { ...s, dayStreak: 4 };
    expect(techMods(s).research).toBeCloseTo(base + 0.12);
    s = { ...s, dayStreak: 50 };
    expect(techMods(s).research).toBeCloseTo(base + 0.3);
  });

  it("prevDayKey volta um dia", () => {
    expect(prevDayKey("2026-03-01")).toBe("2026-02-28");
  });
});

describe("grandes projetos", () => {
  const ready = (): CityState => {
    const s = createCity(1, T0);
    return { ...s, regionId: "salvador", population: 400, money: 10_000, calendarOffset: 40 * 4 };
  };

  it("recusa projeto bloqueado, valor acima do que falta e sem dinheiro", () => {
    const s = ready();
    expect(applyCommand({ ...s, population: 10 }, { type: "project", id: "exposicao", amount: 500 }).ok).toBe(false);
    expect(applyCommand(s, { type: "project", id: "exposicao", amount: projectCost(s, "exposicao") + 1 }).ok).toBe(false);
    expect(applyCommand({ ...s, money: 50 }, { type: "project", id: "exposicao", amount: 500 }).ok).toBe(false);
    expect(applyCommand(s, { type: "project", id: "exposicao", amount: 50 }).ok).toBe(false);
  });

  it("aportes tiram do caixa; pago por inteiro, inaugura no fim do ciclo e dá o bônus", () => {
    let s = ready();
    const cost = projectCost(s, "exposicao");
    const r1 = applyCommand(s, { type: "project", id: "exposicao", amount: 1000 });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.state.money).toBe(s.money - 1000);
    expect(invested(r1.state, "exposicao")).toBe(1000);
    const r2 = applyCommand(r1.state, { type: "project", id: "exposicao", amount: cost - 1000 });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    s = r2.state;
    const taxBefore = techMods(s).tax;
    expect(isDone(s, "exposicao")).toBe(false);
    // Pago: não aceita mais aportes até inaugurar.
    expect(applyCommand(s, { type: "project", id: "exposicao", amount: 100 }).ok).toBe(false);
    const { state, report } = resolveCycle(s, T0);
    expect(report.projectsDone).toEqual(["exposicao"]);
    expect(isDone(state, "exposicao")).toBe(true);
    expect(techMods(state).tax).toBeCloseTo(taxBefore + (PROJECTS.exposicao.mods.tax ?? 0));
  });

  it("o custo segue a dificuldade", () => {
    const s = ready();
    expect(projectCost({ ...s, difficulty: "facil" }, "metro")).toBeLessThan(projectCost(s, "metro"));
    expect(projectCost({ ...s, difficulty: "dificil" }, "metro")).toBeGreaterThan(projectCost(s, "metro"));
  });
});
