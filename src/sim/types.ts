// Tipos centrais da simulação. Este pacote é TypeScript puro e determinístico:
// roda igual no cliente (previsão otimista) e no servidor (validação autoritativa).

export const RANKS = ["D", "C", "B", "A", "S"] as const;
export type Rank = (typeof RANKS)[number];

export type ResourceId = "food" | "wood" | "ore" | "planks" | "metal" | "goods";
export type BiomeId = "plains" | "forest" | "mountains" | "desert" | "tundra";

export type BuildingType =
  | "road"
  | "cityhall"
  /** Alas da prefeitura (ela ocupa 3 tiles em linha): ocupam o terreno, sem função própria. */
  | "cityhall_wing"
  /** Legado (v1): casas viraram zonas residenciais na migração para v2. */
  | "house"
  | "farm"
  | "lumberyard"
  | "mine"
  | "sawmill"
  | "smelter"
  | "monument"
  | "thermal_plant"
  | "wind_turbine"
  | "hydro_plant"
  | "warehouse"
  | "silo"
  | "water_pump"
  | "water_tower"
  | "water_treatment"
  | "police"
  | "fire_station"
  | "prison"
  | "hospital"
  | "clinic"
  | "labor_office"
  | "school"
  | "college"
  | "library"
  | "museum"
  | "plaza"
  | "park"
  | "zoo"
  | "stadium"
  | "highway"
  | "onramp"
  | "rail"
  | "bus_stop"
  | "train_station"
  | "airport"
  | "seaport"
  | "tunnel"
  | "desalination"
  | "marina"
  | "solar_plant"
  | "nuclear_plant"
  | "recycling_center"
  | "fusion_plant"
  /** Construções grandes (ocupam vários tiles): o dono fica no canto de cima; o resto são "partes". */
  | "part"
  | "university"
  | "worker_coop"
  | "incubator"
  | "intermodal";

/** 0 = terra, 1 = água doce (rio, lago), 2 = mar (água salgada, Fase 9). */
export type Terrain = 0 | 1 | 2;

/** Camada de zoneamento: 0 = sem zona, 1 = residencial, 2 = comercial, 3 = industrial. */
export const ZONE = { NONE: 0, R: 1, C: 2, I: 3 } as const;
export type ZoneCode = (typeof ZONE)[keyof typeof ZONE];
export type ZoneKind = "R" | "C" | "I";
export const ZONE_KINDS: ZoneKind[] = ["R", "C", "I"];

export interface Building {
  id: number;
  type: BuildingType;
  x: number;
  y: number;
  /** Estradas: conservação 0..100 (abaixo de 30, danificada). Ausente = 100. */
  condition?: number;
  /** Danificada por desastre: não opera até ser reparada (Fase 5). */
  damaged?: boolean;
  /** Caixa d'água: água guardada (Fase 6). */
  water?: number;
  /** Em obra até este ciclo (cyclesCompleted): não opera antes disso. */
  readyAt?: number;
  /** Ciclo em que foi construída ou renovada (desgaste). */
  builtAt?: number;
  /** Só em "part": id da construção grande a que este tile pertence. */
  of?: number;
}

export interface Bond {
  id: number;
  principal: number;
  /** Juros anuais (ex.: 0.05 = 5% ao ano). */
  rate: number;
  issuedCycle: number;
}

/** Chave no formato "recurso:rank", ex.: "wood:A" */
export type InventoryKey = `${ResourceId}:${Rank}`;
export type Inventory = Partial<Record<InventoryKey, number>>;

export const CURRENT_SCHEMA_VERSION = 21;

export interface CityState {
  /** Versão do formato do estado; ver migrate.ts. */
  schemaVersion: number;
  /** Incrementa a cada mutação aceita; usado para detectar estado obsoleto. */
  version: number;
  seed: number;
  biome: BiomeId;
  /** Região climática escolhida na fundação (id da tabela em climate.ts); null = ainda não escolhida. */
  regionId: string | null;
  /** Nome da cidade escolhido pelo jogador (ausente = cidade sem nome: usa o da região). */
  name?: string;
  /**
   * Trimestre real em que a cidade foi fundada (0..3). O calendário da cidade começa
   * nessa estação: índice do calendário = ciclos concluídos + calendarOffset.
   */
  calendarOffset: number;
  width: number;
  height: number;
  terrain: Terrain[];
  /** Altitude de cada tile, 0..3 (Fase 9). */
  elevation: number[];
  /** 1 = árvore no tile (Fase 9). */
  trees: number[];
  /** Negócios próprios dos moradores: empreendedores e cooperativas (ver business.ts). */
  business: import("./business").BusinessState;
  /** IPTU: imposto sobre o valor do solo dos lotes residenciais, 0 a 10 (%). */
  landTax: number;
  /** Fim de jogo (golpe fascista): a cidade deixa de funcionar. null = o jogo segue. */
  ended: { cause: "golpe"; cycle: number } | null;
  /** Câmara de vereadores, propostas e leis em vigor (ver council.ts e laws.ts). */
  council: import("./laws").CouncilState;
  /** Vida de cada morador: idade, família e poupança (ver people.ts). */
  people: Record<number, import("./people").Life>;
  /** Idade de aposentar e previdência pública e privada (ver pension.ts). */
  pension: import("./pension").PensionPolicy;
  /** Greve do ciclo: fração dos trabalhadores parada e as causas (ver strikes.ts). */
  strike: import("./strikes").StrikeState;
  /** Jornada e pagamento por setor (ver labor.ts). */
  labor: import("./labor").LaborRules;
  /** Tecnologias pesquisadas (ver tech.ts). */
  techs: string[];
  /** Pesquisa em andamento: alvo escolhido e pontos acumulados (sem alvo, ficam guardados). */
  research: { target: string | null; progress: number };
  /** Eventos aleatórios em andamento (ver events.ts). */
  events: import("./events").ActiveEvent[];
  buildings: Building[];
  nextId: number;

  // ── Camadas por tile (arrays paralelos de width*height) ──
  /** ZoneCode por tile. */
  zoneType: ZoneCode[];
  /** 0 = leve, 1 = densa. */
  zoneDensity: (0 | 1)[];
  /** Nível de desenvolvimento do lote (0 = terreno vazio). */
  zoneLevel: number[];
  /** 1 = linha de transmissão no tile (pode coexistir com estrada). */
  wires: (0 | 1)[];
  /** 1 = cano de água (camada subterrânea; passa sob estradas, lotes e construções). */
  pipes: (0 | 1)[];

  money: number;
  population: number;
  /** Ids dos moradores (nome, aparência, casa, emprego e humor são derivados: citizens.ts). */
  citizens: number[];
  nextCitizenId: number;
  /** Ciclo do último desastre (humor dos moradores). */
  lastDisasterCycle: number | null;
  inventory: Inventory;
  // ── Fase 4: orçamento ──
  /** Alíquota de imposto por zona (%, 0..20). */
  taxes: Record<ZoneKind, number>;
  /** Verba por departamento (%, 0..100). */
  funding: { transport: number; energy: number; police: number; fire: number; health: number; education: number };
  // ── Fase 7: qualidade de vida ──
  /** Quociente educacional médio (0..150). */
  eq: number;
  /** Expectativa de vida (anos). */
  lifeExpectancy: number;
  bonds: Bond[];
  nextBondId: number;
  /** Decretos ativos → ciclo em que foram ativados. */
  ordinances: Partial<Record<import("./finance").OrdinanceId, number>>;
  difficulty: "facil" | "medio" | "dificil";
  /** Grandes projetos: quanto já foi investido e o ciclo da inauguração. */
  projects?: Partial<Record<import("./projects").ProjectId, { invested: number; doneAt?: number }>>;
  /** Constância: dias seguidos batendo a meta de ciclos do dia, o recorde e o último dia com meta. */
  dayStreak?: number;
  bestDayStreak?: number;
  goalDay?: string | null;
  // ── Fase 5: riscos ──
  insurance: { plan: "none" | "basico" | "completo"; since: number; bonusMalus: number; lastClaimCycle: number | null };
  /** Ciclos quebrados seguidos (zera ao concluir um ciclo); agrava os desastres. */
  breaks: number;
  /** Política de excedente por recurso (Fase 3). */
  policies: Record<ResourceId, { mode: "stock" | "sell_surplus" | "sell_percent" | "reserve"; value: number }>;
  /** Ciclos de foco consecutivos (com decaimento, nunca zera de uma vez). */
  streak: number;
  /** true depois de sair pelo menu: a sequência fica guardada (sem decair) até o próximo ciclo. */
  streakFrozen: boolean;
  /** Quantos desastres a cidade já sofreu (varia o sorteio do próximo). */
  disasterCount: number;
  cyclesCompleted: number;
  /** Timestamp (ms) da última conclusão de ciclo. */
  lastCycleAt: number | null;
  /** Data UTC (YYYY-MM-DD) usada para o limite diário de recompensas. */
  dayKey: string;
  cyclesToday: number;
}

export type Command =
  | { type: "build"; building: BuildingType; x: number; y: number }
  | { type: "demolish"; x: number; y: number; underground?: boolean }
  | { type: "wire"; x: number; y: number }
  | { type: "pipe"; x: number; y: number }
  | { type: "policy"; resource: ResourceId; mode: "stock" | "sell_surplus" | "sell_percent" | "reserve"; value: number }
  | { type: "rename"; name: string }
  | { type: "budget"; taxes?: Record<ZoneKind, number>; funding?: Partial<CityState["funding"]>; landTax?: number }
  | { type: "ordinance"; id: keyof CityState["ordinances"]; active: boolean }
  | { type: "bond"; action: "issue" | "repay" }
  | { type: "insurance"; plan: "none" | "basico" | "completo" }
  | { type: "repair"; x: number; y: number }
  | { type: "research"; tech: string | null }
  | { type: "project"; id: import("./projects").ProjectId; amount: number }
  | { type: "renew"; x: number; y: number }
  | { type: "bill"; id: number; approve: boolean }
  | { type: "repeal"; law: import("./laws").LawId }
  | { type: "pension"; retireAge?: number; publicOn?: boolean; publicRate?: number; publicLevel?: 1 | 2 | 3; privateOn?: boolean; privateSubsidy?: number }
  | { type: "labor"; sector: import("./labor").Sector; hours?: import("./labor").Hours; pay?: import("./labor").Pay }
  | { type: "terraform"; action: "raise" | "lower" | "water" | "land" | "tree"; x: number; y: number }
  | {
      type: "zone";
      /** "none" remove o zoneamento de lotes vazios. */
      zone: ZoneKind | "none";
      dense: boolean;
      x0: number;
      y0: number;
      x1: number;
      y1: number;
    };

export interface CycleReport {
  rank: Rank;
  streak: number;
  /** Ano e trimestre (0..3) da estação que este ciclo de foco viveu. */
  year: number;
  quarter: number;
  rewarded: boolean;
  produced: Inventory;
  consumed: Inventory;
  wasted: Inventory;
  /** Importado automaticamente (unidades) e o custo. */
  bought: Inventory;
  importCost: number;
  /** Vendido ao mercado externo (política ou excesso de estoque) e a receita. */
  sold: Inventory;
  salesRevenue: number;
  /** Perdido (comida estragada). */
  lost: Inventory;
  /** Balanço por recurso (unidades, todas as qualidades). */
  ledger: Partial<Record<ResourceId, { produced: number; consumed: number; bought: number; sold: number; lost: number; stock: number; capacity: number }>>;
  taxes: number;
  upkeep: number;
  /** Livro-caixa do ciclo por categoria (Fase 4). */
  finance: FinanceBreakdown;
  populationBefore: number;
  populationAfter: number;
  starving: boolean;
  netMoney: number;
  power: { capacity: number; demand: number; brownout: boolean };
  /** Água (Fase 6): produção, guardado nas caixas, consumo e se faltou. */
  water?: { produced: number; stored: number; demand: number; supplied: number; shortage: boolean };
  /** Clima da estação vivida (null se a cidade ainda não escolheu a região). */
  weather: WeatherSummary | null;
  zones: { grown: number; declined: number };
  /** Trânsito (Fase 8). */
  traffic?: { trips: number; failed: number; congested: number; bus: number; rail: number; avgCommute: number };
  /** Qualidade de vida (Fase 7): médias nos lotes ocupados e indicadores da cidade. */
  services?: { crime: number; pollution: number; landValue: number; eq: number; lifeExpectancy: number };
  /** Seguro: a apólice foi cancelada por falta de dinheiro para o prêmio. */
  insuranceLapsed?: boolean;
  /** Pesquisa: pontos do ciclo e tecnologias concluídas. */
  research?: { points: number; done: string[] };
  /** Grandes projetos inaugurados neste ciclo. */
  projectsDone?: import("./projects").ProjectId[];
  /** Meta do dia batida neste ciclo: a constância (dias seguidos) que ela formou. */
  dayGoal?: { streak: number };
  /** Eventos aleatórios do ciclo (e desafios cumpridos ou vencidos). */
  events?: import("./events").EventNews[];
  /** Nascimentos, mortes e casamentos do ciclo (ver demography.ts). */
  demography?: import("./demography").DemographyReport;
  /** Câmara no ciclo: eleição, proposta e arquivadas (ver council.ts). */
  council?: import("./council").CouncilReport;
  /** Aposentadoria do ciclo (ver pensionsystem.ts). */
  pension?: import("./pensionsystem").PensionReport;
  /** Multiplicador de produção pelo humor da cidade neste ciclo (0,85 a 1,15). */
  happyOutput?: number;
  /** Negócios próprios no ciclo (ver business.ts). */
  business?: import("./business").BusinessReport;
  /** Greve que valeu neste ciclo (ver strikes.ts). */
  strike?: import("./strikes").StrikeState;
  /** Humor dos moradores ao fim do ciclo, e quem chegou/saiu. */
  citizens?: { feliz: number; ok: number; triste: number; arrived: number; left: number };
  jobs: { total: number; filled: number; unemployed: number };
}

export interface WeatherSummary {
  season: string;
  label: string;
  temp: number;
  rain: number;
  wind: number;
  effects: ClimateEffects;
}

/** Multiplicadores do clima sobre a simulação (1 = neutro). */
export interface ClimateEffects {
  /** Produção das fazendas. */
  farm: number;
  /** Geração eólica. */
  wind: number;
  /** Geração hidrelétrica. */
  hydro: number;
  /** Consumo de energia de lotes R/C (aquecimento ou refrigeração). */
  demand: number;
  /** Água que as bombas conseguem tirar (chuva e seca). */
  water: number;
  /** Frete: desconto nas importações (e metade disso a mais nas vendas), de 0 a 0,2. Opcional. */
  trade?: number;
  /** Ciclo econômico: preço de tábuas, metal e bens no mercado (1 = neutro). Opcional. */
  market?: number;
}

export interface FinanceBreakdown {
  /** IPTU (renda do solo). */
  landTax: number;
  taxR: number;
  taxC: number;
  taxI: number;
  ordinanceRevenue: number;
  ordinanceCost: number;
  sales: number;
  imports: number;
  upkeepTransport: number;
  upkeepEnergy: number;
  upkeepServices: number;
  upkeepOther: number;
  /** Administração municipal: cresce com a população (balanceamento). */
  upkeepAdmin: number;
  /** Dinheiro de eventos aleatórios (mecenas, festival, prêmios de desafios). */
  events: number;
  /** Custo de guardar o estoque. */
  storage: number;
  interest: number;
  insurance: number;
  /** Previdência: déficit público e subsídio privado. */
  pension: number;
  /** Verbas das leis municipais em vigor. */
  laws: number;
  /** Imposto dos negócios próprios (empreendedores e cooperativas). */
  business: number;
}
