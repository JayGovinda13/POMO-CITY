import type { CityState } from "./types";

/**
 * Constância de dias: dias seguidos em que o jogador fez pelo menos DAILY_GOAL ciclos.
 * A sequência de ciclos (Rank D → S) mede o foco dentro de um dia; a constância mede o hábito,
 * que é o que o Pomodoro quer construir. Cada dia seguido dá +3% de pesquisa (até +30%).
 */
export const DAILY_GOAL = 4;
export const CONSTANCY_RESEARCH_PER_DAY = 0.03;
export const CONSTANCY_RESEARCH_MAX = 0.3;

/** Dia anterior a uma chave "AAAA-MM-DD". */
export const prevDayKey = (key: string) => new Date(Date.parse(`${key}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Começo de um dia novo (antes do primeiro ciclo dele): a constância quebra se ontem não bateu a meta. Muta `s`. */
export function startDay(s: CityState, today: string): void {
  if (s.goalDay && s.goalDay !== prevDayKey(today) && s.goalDay !== today) s.dayStreak = 0;
}

/** Ciclo concluído hoje: ao bater a meta do dia, a constância sobe. Muta `s`; devolve a nova constância se subiu. */
export function countGoal(s: CityState, today: string): number | null {
  if (s.cyclesToday !== DAILY_GOAL || s.goalDay === today) return null;
  s.dayStreak = s.goalDay === prevDayKey(today) ? (s.dayStreak ?? 0) + 1 : 1;
  s.bestDayStreak = Math.max(s.bestDayStreak ?? 0, s.dayStreak);
  s.goalDay = today;
  return s.dayStreak;
}

/** Constância que vale agora: zero se o último dia com meta não foi hoje nem ontem. */
export function currentDayStreak(s: Partial<Pick<CityState, "dayStreak" | "goalDay">>, today: string): number {
  if (!s.goalDay || (s.goalDay !== today && s.goalDay !== prevDayKey(today))) return 0;
  return s.dayStreak ?? 0;
}

export const constancyResearch = (s: Partial<Pick<CityState, "dayStreak">>) =>
  Math.min(CONSTANCY_RESEARCH_MAX, (s.dayStreak ?? 0) * CONSTANCY_RESEARCH_PER_DAY);
