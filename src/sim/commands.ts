import { BUILDINGS, PIPE_COST, WIRE_COST, ZONES } from "./catalog";
import { MAX_ZONE_AREA } from "./config";
import { LIFE, ageOf, buildCyclesOf, renewCost, underConstruction } from "./lifecycle";
import { DEFAULT_PENSION } from "./pension";
import { decideBill, ordinanceFavor, repealLaw } from "./council";
import { hasLaw } from "./laws";
import { DEFAULT_LABOR, HOURS_OPTIONS, SECTOR_IDS, rulesOf } from "./labor";
import { RESOURCE_IDS, payMaterials, quoteMaterials, validatePolicy } from "./economy";
import { BOND_VALUE, DEPARTMENTS, MAX_LAND_TAX, MAX_TAX, ORDINANCES, creditRating, type Department } from "./finance";
import { ecoSpread } from "./ecocycle";
import { PLANS, repairCost } from "./insurance";
import { DIRS4 } from "./grid";
import { ZONE, type CityState, type Command, type ZoneCode } from "./types";
import { lockReason } from "./unlocks";
import { sanitizeCityName } from "./founding";
import { anchorAt, anchorOf, buildingAt, footprintTiles, idx, inBounds, isHall } from "./world";
import { RANK_TERRAFORM, TERRAFORM, isWater, MAX_ELEVATION } from "./terrain";
import { addTo } from "./inventory";
import { techLock } from "./tech";
import { PROJECTS, contributionError } from "./projects";
import { RANKS, type BuildingType, type Rank } from "./types";
import type { MaterialCost } from "./catalog";

/** Ponte (Fase 9): via sobre a água custa 4× em dinheiro e 2× em materiais. */
export const BRIDGE_MONEY = 4;
export const BRIDGE_MATERIALS = 2;

/** Custo real de uma construção naquele tile (ponte sobre a água custa mais). */
export function buildCost(s: CityState, type: BuildingType, x: number, y: number): { money: number; materials: MaterialCost[]; bridge: boolean } {
  const def = BUILDINGS[type];
  const bridge = !!def.linear && inBounds(s, x, y) && isWater(s.terrain[idx(s, x, y)]);
  const k = bridge ? BRIDGE_MATERIALS : 1;
  return {
    money: def.cost * (bridge ? BRIDGE_MONEY : 1),
    materials: (def.materials ?? []).map((m) => ({ ...m, qty: m.qty * k })),
    bridge,
  };
}

/** Rank do foco atual (para o desconto da terraplanagem). */
const currentRank = (s: CityState): Rank => RANKS[Math.max(0, Math.min(Math.max(1, s.streak), RANKS.length) - 1)];

/** Custo da terraplanagem com o desconto do Rank atual. */
export const terraformCost = (s: CityState, action: keyof typeof TERRAFORM) => Math.ceil(TERRAFORM[action].cost * RANK_TERRAFORM[currentRank(s)]);

/** Corta a árvore do tile (se houver): rende 1 madeira. */
function clearTree(s: CityState, i: number) {
  if (!s.trees?.[i]) return;
  s.trees[i] = 0;
  addTo(s.inventory, "wood", "D", 1);
}

export type CommandResult = { ok: true; state: CityState } | { ok: false; error: string };

export const cloneState = (s: CityState): CityState => structuredClone(s);

const isInt = (v: unknown): v is number => Number.isInteger(v);

export interface ZoneArea {
  tiles: number[];
  cost: number;
}

/** Tiles que um comando de zoneamento realmente altera, e quanto custa. */
export function zoneArea(s: CityState, cmd: Extract<Command, { type: "zone" }>): ZoneArea | string {
  const { x0, y0, x1, y1 } = cmd;
  if (![x0, y0, x1, y1].every(isInt) || !inBounds(s, x0, y0) || !inBounds(s, x1, y1)) return "Fora do mapa";
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  if ((bx - ax + 1) * (by - ay + 1) > MAX_ZONE_AREA) return `Área máxima: ${MAX_ZONE_AREA} tiles`;

  const occupied = new Set(s.buildings.map((b) => idx(s, b.x, b.y)));
  const code: ZoneCode = cmd.zone === "none" ? ZONE.NONE : ZONE[cmd.zone];
  const density = cmd.dense ? 1 : 0;
  const tiles: number[] = [];
  let cost = 0;
  for (let y = ay; y <= by; y++)
    for (let x = ax; x <= bx; x++) {
      const i = idx(s, x, y);
      // Água, construções, linhas e lotes já desenvolvidos ficam de fora.
      if (isWater(s.terrain[i]) || occupied.has(i) || s.wires[i] || s.zoneLevel[i] > 0) continue;
      if (s.zoneType[i] === code && (code === ZONE.NONE || s.zoneDensity[i] === density)) continue;
      tiles.push(i);
      if (cmd.zone !== "none") cost += ZONES[cmd.zone].cost[density];
    }
  return { tiles, cost };
}

/** Por que um quadrado N×N a partir de (x, y) não aceita uma construção grande (null = serve). */
export function bigAreaError(s: CityState, x: number, y: number, n: number): string | null {
  const e0 = s.elevation?.[idx(s, x, y)] ?? 0;
  for (let dy = 0; dy < n; dy++)
    for (let dx = 0; dx < n; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (!inBounds(s, tx, ty)) return `Precisa de ${n}×${n} quadrados livres (fora do mapa)`;
      const i = idx(s, tx, ty);
      if (isWater(s.terrain[i])) return `Precisa de ${n}×${n} quadrados de terra firme`;
      if (s.buildings.some((b) => b.x === tx && b.y === ty)) return `Precisa de ${n}×${n} quadrados livres`;
      if (s.zoneLevel[i] > 0) return "Há um lote desenvolvido no caminho — demolir primeiro";
      if (s.wires[i]) return "Há uma linha de transmissão no caminho";
      if ((s.elevation?.[i] ?? 0) !== e0) return `Precisa de ${n}×${n} quadrados no mesmo nível (terreno plano)`;
    }
  return null;
}

/** Verifica se um comando é válido sem alterar o estado. */
export function validateCommand(s: CityState, cmd: Command): string | null {
  if (cmd.type === "zone") {
    if (cmd.zone !== "none" && !(cmd.zone in ZONES)) return "Zona inválida";
    if (cmd.dense && cmd.zone !== "none") {
      const lock = lockReason(ZONES[cmd.zone].denseRequires, s);
      if (lock) return `Zona densa: ${lock.toLowerCase()}`;
    }
    const area = zoneArea(s, cmd);
    if (typeof area === "string") return area;
    if (area.tiles.length === 0) return "Nada a zonear nessa área";
    if (s.money < area.cost) return "Dinheiro insuficiente";
    return null;
  }

  if (cmd.type === "policy") {
    if (!RESOURCE_IDS.includes(cmd.resource)) return "Recurso inválido";
    return validatePolicy({ mode: cmd.mode, value: cmd.value });
  }

  if (cmd.type === "rename") {
    if (!sanitizeCityName(cmd.name)) return "Digite um nome para a cidade";
    return null;
  }

  if (cmd.type === "budget") {
    for (const v of Object.values(cmd.taxes ?? {})) if (!isInt(v) || v < 0 || v > MAX_TAX) return `Impostos de 0 a ${MAX_TAX}%`;
    if (cmd.taxes && !["R", "C", "I"].every((k) => k in cmd.taxes!)) return "Impostos incompletos";
    for (const v of Object.values(cmd.funding ?? {})) if (!isInt(v) || v < 0 || v > 100) return "Verba de 0 a 100%";
    if (cmd.funding && Object.keys(cmd.funding).some((k) => !DEPARTMENTS.includes(k as Department))) return "Departamento desconhecido";
    if (cmd.landTax !== undefined && (!isInt(cmd.landTax) || cmd.landTax < 0 || cmd.landTax > MAX_LAND_TAX)) return `IPTU de 0 a ${MAX_LAND_TAX}%`;
    return null;
  }

  if (cmd.type === "bill") {
    if (!s.council?.bills.some((b) => b.id === cmd.id)) return "Esta proposta não está mais na pauta";
    return null;
  }
  if (cmd.type === "repeal") {
    return s.council?.laws.includes(cmd.law) ? null : "Esta lei não está em vigor";
  }

  if (cmd.type === "pension") {
    const isI = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
    if (cmd.retireAge !== undefined && !isI(cmd.retireAge, 60, 70)) return "Idade de aposentar de 60 a 70 anos";
    if (cmd.publicRate !== undefined && !isI(cmd.publicRate, 0, 15)) return "Contribuição de 0 a 15%";
    if (cmd.publicLevel !== undefined && ![1, 2, 3].includes(cmd.publicLevel)) return "Nível de benefício 1, 2 ou 3";
    if (cmd.privateSubsidy !== undefined && !isI(cmd.privateSubsidy, 0, 100)) return "Subsídio de 0 a 100%";
    if (cmd.publicOn !== undefined && typeof cmd.publicOn !== "boolean") return "Valor inválido";
    if (cmd.privateOn !== undefined && typeof cmd.privateOn !== "boolean") return "Valor inválido";
    const cur = s.pension ?? DEFAULT_PENSION;
    const next = { ...cur, ...Object.fromEntries(Object.entries(cmd).filter(([k, v]) => k !== "type" && v !== undefined)) };
    if (JSON.stringify(next) === JSON.stringify(cur)) return "Nada a mudar";
    return null;
  }

  if (cmd.type === "labor") {
    if (!SECTOR_IDS.includes(cmd.sector)) return "Setor desconhecido";
    if (cmd.hours === undefined && cmd.pay === undefined) return "Nada a mudar";
    if (cmd.hours !== undefined && !HOURS_OPTIONS.includes(cmd.hours)) return "Jornada de 6, 8, 10 ou 12 horas";
    if (cmd.hours !== undefined && cmd.hours > 8 && hasLaw(s, "jornada_8h")) return "Lei da jornada máxima: até 8 horas";
    if (cmd.pay !== undefined && cmd.pay !== "tempo" && cmd.pay !== "peca") return "Pagamento por tempo ou por peça";
    const r = rulesOf(s, cmd.sector);
    if ((cmd.hours ?? r.hours) === r.hours && (cmd.pay ?? r.pay) === r.pay) return "Já é assim neste setor";
    return null;
  }

  if (cmd.type === "ordinance") {
    if (!(cmd.id in ORDINANCES)) return "Decreto desconhecido";
    const active = s.ordinances[cmd.id] !== undefined;
    if (cmd.active === active) return cmd.active ? "Decreto já está em vigor" : "Decreto não está em vigor";
    return null;
  }

  if (cmd.type === "bond") {
    if (cmd.action === "issue") {
      const r = creditRating(s);
      if (s.bonds.length >= r.maxBonds) return `Rating ${r.rating}: o banco não empresta mais`;
      return null;
    }
    if (cmd.action === "repay") {
      if (!s.bonds.length) return "Não há títulos a pagar";
      if (s.money < s.bonds[0].principal) return `Precisa de $${s.bonds[0].principal} para quitar o título mais antigo`;
      return null;
    }
    return "Ação inválida";
  }

  if (cmd.type === "insurance") {
    if (cmd.plan !== "none" && !(cmd.plan in PLANS)) return "Plano inválido";
    if (cmd.plan === s.insurance.plan) return "Esse já é o plano atual";
    return null;
  }

  if (cmd.type === "research") {
    if (cmd.tech === null) return null;
    return techLock(s, cmd.tech);
  }

  if (cmd.type === "project") {
    if (!Object.hasOwn(PROJECTS, cmd.id)) return "Projeto desconhecido";
    return contributionError(s, cmd.id, cmd.amount);
  }

  if (!isInt(cmd.x) || !isInt(cmd.y) || !inBounds(s, cmd.x, cmd.y)) return "Fora do mapa";

  if (cmd.type === "renew") {
    const b = anchorAt(s, cmd.x, cmd.y);
    if (!b || !LIFE[b.type]) return "Só máquinas e usinas se renovam";
    if (b.damaged) return "Repare antes de renovar";
    if (underConstruction(b, s)) return "Ainda em obra";
    if (ageOf(b, s) <= 0) return "Já está nova";
    const cost = renewCost(b.type);
    if (s.money < cost) return `Renovar custa $${cost}`;
    return null;
  }
  if (cmd.type === "repair") {
    const b = anchorAt(s, cmd.x, cmd.y);
    if (!b?.damaged) return "Nada danificado aqui";
    const cost = repairCost(b.type);
    if (s.money < cost) return `Reparo custa $${cost}`;
    return null;
  }
  const i = idx(s, cmd.x, cmd.y);
  const here = buildingAt(s, cmd.x, cmd.y);

  if (cmd.type === "pipe") {
    // Canos ficam no subsolo: passam sob estradas, lotes e construções (Fase 6).
    if (isWater(s.terrain[i])) return "Canos não passam sob a água";
    if (s.pipes[i]) return "Já existe um cano aqui";
    if (s.money < PIPE_COST) return "Dinheiro insuficiente";
    return null;
  }

  if (cmd.type === "wire") {
    if (isWater(s.terrain[i])) return "Linhas não passam sobre a água";
    if (s.wires[i]) return "Já existe uma linha aqui";
    if (here && !BUILDINGS[here.type].linear) return "Linhas só cruzam vias ou terreno livre";
    if (s.zoneLevel[i] > 0) return "Lote ocupado";
    if (s.money < WIRE_COST) return "Dinheiro insuficiente";
    return null;
  }

  if (cmd.type === "build") {
    const def = BUILDINGS[cmd.building];
    if (!def || !def.buildable) return "Construção inválida";
    const lock = lockReason(def.requires, s);
    if (lock) return lock;
    // Vias atravessam a água como ponte (Fase 9); o resto precisa de terra firme.
    if (isWater(s.terrain[i]) && !def.linear) return "Não dá para construir na água (vias viram ponte)";
    if (def.minElevation && (s.elevation?.[i] ?? 0) < def.minElevation) return `Só em terreno de nível ${def.minElevation}+ (morro)`;
    if (here) return "Tile ocupado";
    if (s.zoneLevel[i] > 0) return "Lote já desenvolvido — demolir primeiro";
    if (s.wires[i] && !def.linear) return "Há uma linha de transmissão aqui";
    if ((def.footprint ?? 1) > 1) {
      const big = bigAreaError(s, cmd.x, cmd.y, def.footprint!);
      if (big) return big;
    }
    if (def.needsWaterAdjacent) {
      const touchesWater = DIRS4.some(([dx, dy]) => {
        const x = cmd.x + dx;
        const y = cmd.y + dy;
        return inBounds(s, x, y) && isWater(s.terrain[idx(s, x, y)]);
      });
      if (!touchesWater) return "Precisa encostar na água";
    }
    if (def.needsSeaAdjacent) {
      const touchesSea = DIRS4.some(([dx, dy]) => {
        const x = cmd.x + dx;
        const y = cmd.y + dy;
        return inBounds(s, x, y) && s.terrain[idx(s, x, y)] === 2;
      });
      if (!touchesSea) return "Precisa encostar no mar";
    }
    // Materiais: do estoque; o que faltar é comprado no mercado externo (até o Rank B).
    const bc = buildCost(s, cmd.building, cmd.x, cmd.y);
    const quote = quoteMaterials(s, bc.materials);
    if (quote.impossible) return quote.impossible;
    if (s.money < bc.money + quote.importCost) {
      return quote.importCost
        ? `Dinheiro insuficiente ($${bc.money} + $${quote.importCost} de materiais importados)`
        : "Dinheiro insuficiente";
    }
    return null;
  }

  if (cmd.type === "terraform") {
    const t = TERRAFORM[cmd.action];
    if (!t) return "Ação inválida";
    if (here) return "Tile ocupado";
    if (s.zoneLevel[i] > 0) return "Lote desenvolvido — demolir primeiro";
    const e = s.elevation?.[i] ?? 0;
    const water = isWater(s.terrain[i]);
    if (cmd.action === "raise") {
      if (water) return "Aterre a água primeiro";
      if (e >= MAX_ELEVATION) return `Altitude máxima: ${MAX_ELEVATION}`;
    } else if (cmd.action === "lower") {
      if (water) return "Já é água";
      if (e <= 0) return "Já está no nível do chão";
    } else if (cmd.action === "water") {
      if (water) return "Já é água";
      if (e > 0) return "Rebaixe até o nível 0 antes de cavar";
      if (s.wires[i] || s.pipes[i]) return "Remova linhas e canos antes";
    } else if (cmd.action === "land") {
      if (s.terrain[i] !== 1) return s.terrain[i] === 2 ? "O mar não pode ser aterrado" : "Já é terra";
    } else if (cmd.action === "tree") {
      if (water) return "Árvore não nasce na água";
      if (s.trees?.[i]) return "Já há uma árvore aqui";
      if (s.wires[i]) return "Há uma linha de transmissão aqui";
    }
    const cost = terraformCost(s, cmd.action);
    const woodImport = t.wood ? quoteMaterials(s, [{ resource: "wood", qty: t.wood }]).importCost : 0;
    if (s.money < cost + woodImport) return "Dinheiro insuficiente";
    return null;
  }

  if (cmd.type === "demolish") {
    if (cmd.underground) return s.pipes[i] ? null : "Não há cano aqui";
    if (here && isHall(here)) return "A prefeitura não pode ser demolida";
    if (!here && !s.wires[i] && !s.zoneType[i] && !s.trees?.[i]) return "Nada para demolir";
    return null;
  }
  return "Comando desconhecido";
}

/** Aplica um comando, retornando um NOVO estado (o original não é alterado). */
export function applyCommand(s: CityState, cmd: Command): CommandResult {
  if (s.ended) return { ok: false, error: "O jogo terminou: golpe fascista" };
  const error = validateCommand(s, cmd);
  if (error) return { ok: false, error };
  const next = cloneState(s);
  mutate(next, cmd);
  return { ok: true, state: next };
}

/** Por que o comando não vale neste estado (null = vale). */
function rejection(s: CityState, cmd: Command): string | null {
  if (s.ended) return "O jogo terminou: golpe fascista";
  return validateCommand(s, cmd);
}

/** Aplica um comando já validado, alterando `next` no lugar. */
function mutate(next: CityState, cmd: Command): void {

  if (cmd.type === "policy") {
    next.policies = { ...next.policies, [cmd.resource]: { mode: cmd.mode, value: cmd.value } };
  } else if (cmd.type === "insurance") {
    // Contratar ou trocar de plano reinicia a carência; o bônus/malus acompanha a cidade.
    next.insurance = { ...next.insurance, plan: cmd.plan, since: next.cyclesCompleted };
  } else if (cmd.type === "renew") {
    const b = anchorAt(next, cmd.x, cmd.y)!;
    next.money -= renewCost(b.type);
    b.builtAt = next.cyclesCompleted;
  } else if (cmd.type === "repair") {
    const b = anchorAt(next, cmd.x, cmd.y)!;
    next.money -= repairCost(b.type);
    delete b.damaged;
  } else if (cmd.type === "rename") {
    next.name = sanitizeCityName(cmd.name)!;
  } else if (cmd.type === "budget") {
    if (cmd.taxes) next.taxes = { R: cmd.taxes.R, C: cmd.taxes.C, I: cmd.taxes.I };
    if (cmd.funding) next.funding = { ...next.funding, ...cmd.funding };
    if (cmd.landTax !== undefined) next.landTax = cmd.landTax;
  } else if (cmd.type === "bill") {
    decideBill(next, cmd.id, cmd.approve);
  } else if (cmd.type === "repeal") {
    repealLaw(next, cmd.law);
  } else if (cmd.type === "pension") {
    const { type: _t, ...patch } = cmd;
    next.pension = { ...(next.pension ?? DEFAULT_PENSION), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as typeof next.pension;
  } else if (cmd.type === "labor") {
    const r = rulesOf(next, cmd.sector);
    next.labor = { ...DEFAULT_LABOR, ...next.labor, [cmd.sector]: { hours: cmd.hours ?? r.hours, pay: cmd.pay ?? r.pay } };
  } else if (cmd.type === "ordinance") {
    ordinanceFavor(next, cmd.id, cmd.active);
    if (cmd.active) next.ordinances = { ...next.ordinances, [cmd.id]: next.cyclesCompleted };
    else {
      const rest = { ...next.ordinances };
      delete rest[cmd.id];
      next.ordinances = rest;
    }
  } else if (cmd.type === "bond") {
    if (cmd.action === "issue") {
      // Juros travados no rating do momento da emissão.
      next.bonds = [...next.bonds, { id: next.nextBondId++, principal: BOND_VALUE, rate: Math.max(0.01, Math.round((creditRating(next).rate + ecoSpread(next)) * 1000) / 1000), issuedCycle: next.cyclesCompleted }];
      next.money += BOND_VALUE;
    } else {
      const [oldest, ...rest] = next.bonds;
      next.money -= oldest.principal;
      next.bonds = rest;
    }
  } else if (cmd.type === "zone") {
    const area = zoneArea(next, cmd) as ZoneArea;
    const code: ZoneCode = cmd.zone === "none" ? ZONE.NONE : ZONE[cmd.zone];
    for (const i of area.tiles) {
      next.zoneType[i] = code;
      next.zoneDensity[i] = code === ZONE.NONE ? 0 : cmd.dense ? 1 : 0;
      next.zoneLevel[i] = 0;
    }
    next.money -= area.cost;
  } else if (cmd.type === "pipe") {
    next.pipes[idx(next, cmd.x, cmd.y)] = 1;
    next.money -= PIPE_COST;
  } else if (cmd.type === "demolish" && cmd.underground) {
    next.pipes[idx(next, cmd.x, cmd.y)] = 0;
  } else if (cmd.type === "project") {
    // Grande projeto: o dinheiro sai na hora; a inauguração vem no fim do próximo ciclo.
    const cur = next.projects?.[cmd.id];
    next.projects = { ...next.projects, [cmd.id]: { ...cur, invested: (cur?.invested ?? 0) + cmd.amount } };
    next.money -= cmd.amount;
  } else if (cmd.type === "research") {
    // Trocar de alvo não perde pontos: o progresso fica guardado para a próxima tecnologia.
    next.research = { ...(next.research ?? { target: null, progress: 0 }), target: cmd.tech };
  } else if (cmd.type === "terraform") {
    const i = idx(next, cmd.x, cmd.y);
    next.money -= terraformCost(next, cmd.action);
    if (cmd.action === "raise") next.elevation[i]++;
    else if (cmd.action === "lower") next.elevation[i]--;
    else if (cmd.action === "water") {
      clearTree(next, i);
      next.terrain[i] = 1;
      next.zoneType[i] = ZONE.NONE;
      next.zoneDensity[i] = 0;
    } else if (cmd.action === "land") {
      payMaterials(next, [{ resource: "wood", qty: TERRAFORM.land.wood! }]);
      next.terrain[i] = 0;
    } else next.trees[i] = 1;
  } else if (cmd.type === "wire") {
    clearTree(next, idx(next, cmd.x, cmd.y));
    next.wires[idx(next, cmd.x, cmd.y)] = 1;
    next.money -= WIRE_COST;
  } else if (cmd.type === "build") {
    const i = idx(next, cmd.x, cmd.y);
    const bc = buildCost(next, cmd.building, cmd.x, cmd.y);
    next.money -= bc.money;
    // Gasta o mínimo de qualidade necessário (preserva o premium) e importa o que faltar.
    payMaterials(next, bc.materials);
    // A árvore do tile vira madeira (Fase 9).
    clearTree(next, i);
    // Obras públicas desfazem o zoneamento do tile (como no modelo clássico).
    next.zoneType[i] = ZONE.NONE;
    next.zoneDensity[i] = 0;
    const wait = buildCyclesOf(cmd.building);
    const anchorId = next.nextId++;
    next.buildings.push({
      id: anchorId,
      type: cmd.building,
      x: cmd.x,
      y: cmd.y,
      builtAt: next.cyclesCompleted + wait,
      ...(wait > 0 ? { readyAt: next.cyclesCompleted + wait } : {}),
    });
    // Construção grande: os outros tiles viram "partes" ligadas ao dono.
    for (const t of footprintTiles({ type: cmd.building, x: cmd.x, y: cmd.y })) {
      if (t.x === cmd.x && t.y === cmd.y) continue;
      const ti = idx(next, t.x, t.y);
      clearTree(next, ti);
      next.zoneType[ti] = ZONE.NONE;
      next.zoneDensity[ti] = 0;
      next.buildings.push({ id: next.nextId++, type: "part", x: t.x, y: t.y, of: anchorId });
    }
  } else {
    // Demolição em camadas: construção → prédio do lote → linha → zoneamento.
    const i = idx(next, cmd.x, cmd.y);
    const here = buildingAt(next, cmd.x, cmd.y);
    if (here) {
      // Construção grande: demolir qualquer tile derruba o prédio inteiro.
      const owner = anchorOf(next, here);
      next.buildings = next.buildings.filter((b) => b.id !== owner.id && b.of !== owner.id && !(b.x === cmd.x && b.y === cmd.y));
    }
    else if (next.zoneLevel[i] > 0) next.zoneLevel[i] = 0;
    else if (next.wires[i]) next.wires[i] = 0;
    else if (next.trees?.[i] && !next.zoneType[i]) clearTree(next, i);
    else {
      next.zoneType[i] = ZONE.NONE;
      next.zoneDensity[i] = 0;
    }
  }
  next.version++;
}

/** Aplica uma fila de comandos; os inválidos são descartados e reportados. */
export function applyCommands(
  s: CityState,
  cmds: Command[],
): { state: CityState; rejected: { index: number; command: Command; error: string }[] } {
  // Uma única cópia para a fila inteira (antes: uma cópia da cidade por comando).
  let state: CityState | null = null;
  const rejected: { index: number; command: Command; error: string }[] = [];
  cmds.forEach((command, index) => {
    const error = rejection(state ?? s, command);
    if (error) {
      rejected.push({ index, command, error });
      return;
    }
    state ??= cloneState(s);
    mutate(state, command);
  });
  return { state: state ?? s, rejected };
}
