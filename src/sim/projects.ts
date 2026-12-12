import type { TechMods } from "./tech";
import type { CityState } from "./types";
import { DIFFICULTY } from "./finance";
import { cityYear } from "./world";

/**
 * Grandes projetos: obras coletivas da cidade pagas aos poucos, sem lugar no mapa.
 * Dão um destino ao caixa que sobra no meio e no fim do jogo (o robô terminava 15 anos com
 * $6 mil a $12 mil parados) e deixam bônus permanentes, como as tecnologias.
 * O investimento é feito na pausa; a inauguração sai no jornal do ciclo seguinte.
 */
export type ProjectId =
  | "exposicao"
  | "teatro"
  | "hospital_escola"
  | "avenida"
  | "saneamento_integral"
  | "estadio"
  | "metro"
  | "parque_tecnologico";

export interface ProjectDef {
  name: string;
  description: string;
  year: number;
  population: number;
  /** Custo no Médio (o Fácil e o Difícil seguem o multiplicador de manutenção). */
  cost: number;
  mods: Partial<TechMods>;
}

export const PROJECTS: Record<ProjectId, ProjectDef> = {
  exposicao: { name: "Exposição Universal", description: "A cidade mostra ao mundo o que produz: +5% de impostos e frete 5% melhor.", year: 1903, population: 100, cost: 2500, mods: { tax: 0.05, trade: 0.05 } },
  teatro: { name: "Teatro Municipal", description: "Ópera, saraus e escolas de arte: +3% de impostos e +10% de pesquisa.", year: 1906, population: 150, cost: 3000, mods: { tax: 0.03, research: 0.1 } },
  hospital_escola: { name: "Hospital-escola", description: "Médicos formados na cidade: +15% de saúde e +10% de pesquisa.", year: 1910, population: 200, cost: 4000, mods: { health: 0.15, research: 0.1 } },
  avenida: { name: "Grande avenida", description: "Um bulevar atravessa a cidade: +15% de capacidade das vias e −5% de crime.", year: 1914, population: 250, cost: 4500, mods: { traffic: 0.15, crime: -0.05 } },
  saneamento_integral: { name: "Saneamento integral", description: "Esgoto tratado em todos os bairros: +15% de água, +10% de saúde e −5% de poluição.", year: 1918, population: 280, cost: 5500, mods: { water: 0.15, health: 0.1, pollution: -0.05 } },
  estadio: { name: "Estádio municipal", description: "Clássicos lotados aos domingos: +5% de impostos e −5% de crime.", year: 1925, population: 320, cost: 7000, mods: { tax: 0.05, crime: -0.05 } },
  metro: { name: "Metrô", description: "Trens subterrâneos: +30% de capacidade das vias e −10% de poluição.", year: 1960, population: 500, cost: 15000, mods: { traffic: 0.3, pollution: -0.1 } },
  parque_tecnologico: { name: "Parque tecnológico", description: "Universidades e empresas lado a lado: +25% de pesquisa e +10% de bens.", year: 1990, population: 700, cost: 25000, mods: { research: 0.25, goods: 0.1 } },
};

export const PROJECT_IDS = Object.keys(PROJECTS) as ProjectId[];

/** Menor aporte de uma vez (o último pode ser menor, para fechar a conta). */
export const MIN_CONTRIBUTION = 100;

export const projectCost = (s: Pick<CityState, "difficulty">, id: ProjectId) =>
  Math.round(PROJECTS[id].cost * (DIFFICULTY[s.difficulty]?.upkeep ?? 1));

export const invested = (s: Pick<CityState, "projects">, id: ProjectId) => s.projects?.[id]?.invested ?? 0;
export const isDone = (s: Pick<CityState, "projects">, id: ProjectId) => s.projects?.[id]?.doneAt !== undefined;

/** Por que o projeto ainda não pode receber dinheiro (null = pode). */
export function projectLock(s: CityState, id: ProjectId): string | null {
  const p = PROJECTS[id];
  if (!p) return "Projeto desconhecido";
  if (isDone(s, id)) return "Já inaugurado";
  if (invested(s, id) >= projectCost(s, id)) return "Pago: inaugura no fim do próximo foco";
  if (cityYear(s) < p.year) return `Disponível em ${p.year}`;
  if (s.population < p.population) return `Requer ${p.population} habitantes`;
  return null;
}

/** Validação de um aporte (null = vale). */
export function contributionError(s: CityState, id: ProjectId, amount: number): string | null {
  const lock = projectLock(s, id);
  if (lock) return lock;
  if (!Number.isInteger(amount) || amount <= 0) return "Valor inválido";
  const left = projectCost(s, id) - invested(s, id);
  if (amount > left) return `Faltam só $${left}`;
  if (amount < Math.min(MIN_CONTRIBUTION, left)) return `Aporte mínimo de $${MIN_CONTRIBUTION}`;
  if (amount > s.money) return "Dinheiro insuficiente";
  return null;
}

/** Bônus dos projetos inaugurados (somados aos das tecnologias, leis e decretos). */
export function projectMods(s: Partial<Pick<CityState, "projects">>): Partial<TechMods> {
  const out: Partial<TechMods> = {};
  for (const id of PROJECT_IDS) {
    if (s.projects?.[id]?.doneAt === undefined) continue;
    const m = PROJECTS[id].mods;
    for (const k of Object.keys(m) as (keyof TechMods)[]) out[k] = (out[k] ?? 0) + (m[k] ?? 0);
  }
  return out;
}

/** Inaugura os projetos já pagos por inteiro. Muta `s`; devolve os inaugurados. */
export function inaugurate(s: CityState): ProjectId[] {
  const done: ProjectId[] = [];
  for (const id of PROJECT_IDS) {
    const p = s.projects?.[id];
    if (!p || p.doneAt !== undefined || p.invested < projectCost(s, id)) continue;
    p.doneAt = s.cyclesCompleted;
    done.push(id);
  }
  return done;
}
