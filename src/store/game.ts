"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { ensureSession } from "@/lib/supabase/client";
import { enableNotifications, ensurePushSubscription, schedulePush } from "@/lib/push";
import {
  applyCommand,
  applyCommands,
  migrateState,
  type BuildingType,
  type CityState,
  type Command,
  type CycleReport,
  type DisasterReport,
  type ZoneKind,
  type TerraformAction,
  type MapOptions,
  RESOURCES,
  MAX_QUEUE,
  anchorAt,
  buildCost,
  quoteMaterials,
} from "@/sim";

/** Modo do passeio: acompanhar um carro, um pedestre, ou câmera livre. */
export type Tour = "car" | "ped" | "off";

/** Ferramentas de zona: "zone-R-light", "zone-I-dense", "zone-none-light" (remover zona). */
export type ZoneTool = `zone-${ZoneKind | "none"}-${"light" | "dense"}`;
/** "pan" = ✋ Mover: arrastar com clique normal move a câmera. */
/** Terraplanagem (Fase 9): "terra-raise", "terra-lower", "terra-water", "terra-land", "terra-tree". */
export type TerraTool = `terra-${TerraformAction}`;
export type Tool = BuildingType | "demolish" | "wire" | "pipe" | "pan" | ZoneTool | TerraTool | null;
/** "water" = visão subterrânea (canos e abastecimento). */
export type Overlay = "none" | "power" | "zones" | "water" | "crime" | "pollution" | "landValue" | "coverage" | "traffic";

export function parseZoneTool(tool: Tool): { zone: ZoneKind | "none"; dense: boolean } | null {
  if (!tool || !tool.startsWith("zone-")) return null;
  const [, zone, density] = tool.split("-");
  return { zone: zone as ZoneKind | "none", dense: density === "dense" };
}

/** Ferramentas que funcionam arrastando um retângulo (as demais "pintam" tile a tile). */
export const isAreaTool = (tool: Tool) => parseZoneTool(tool) !== null;
export type Phase = "loading" | "idle" | "focus" | "break";
/** Tela inicial (Continuar / Novo jogo) ou o jogo em si. */
export type Screen = "menu" | "game";

interface ServerConfig {
  focusSeconds: number;
  breakSeconds: number;
  longBreakSeconds: number;
  longBreakEvery: number;
}

interface ServerSnapshot {
  state: CityState;
  activeCycle: { startedAt: number; endsAt: number } | null;
  presence?: "playing" | "exited";
  disaster?: DisasterReport | null;
  serverNow: number;
  config: ServerConfig;
  report?: CycleReport;
  /** O foco terminou há muito tempo sem sinal do jogo: o ciclo foi encerrado sem render. */
  lapsed?: boolean;
  rejected?: { index: number; command: Command; error: string }[];
  error?: string;
  /** Motivo do erro, para o cliente reagir (ex.: "bad_queue", "not_founded"). */
  code?: string;
}

interface GameStore {
  /** Último estado autoritativo vindo do servidor. */
  serverState: CityState | null;
  /** Comandos da pausa ainda não enviados (persistidos localmente). */
  pending: Command[];
  /** Obras propostas e ainda não confirmadas (modo "confirmar obras"). */
  draft: Command[];
  /** Confirmar obras antes de valer (padrão: ligado em telas de toque). */
  confirmMode: boolean;
  setConfirmMode(on: boolean): void;
  confirmDraft(): void;
  cancelDraft(): void;
  undoDraft(): void;
  /** serverState + pending + draft: o que o jogador vê. */
  city: CityState | null;
  phase: Phase;
  /** Fim da fase atual, já convertido para o relógio local. */
  endsAt: number | null;
  /** Início da pausa atual (relógio local). */
  breakStartedAt: number;
  /** Última interação do jogador com a página (clique, toque, tecla, rolagem). */
  lastInput: number;
  markInput(): void;
  /**
   * A pausa acabou sem ninguém mexer no jogo: o foco não começa sozinho (não dá para
   * "focar" com a aba aberta e ninguém na frente dela). Espera o clique em Iniciar foco.
   */
  waiting: boolean;
  /** Fim da pausa: começa o foco se o jogador esteve presente, senão fica esperando. */
  breakEnded(): boolean;
  /** Diferença relógio do servidor − relógio local. */
  clockSkew: number;
  config: ServerConfig | null;
  tool: Tool;
  overlay: Overlay;
  report: CycleReport | null;
  /** Último relatório recebido (fica disponível no livro-caixa depois de fechado). */
  lastReport: CycleReport | null;
  disaster: DisasterReport | null;
  tutorialOpen: boolean;
  setTutorialOpen(open: boolean): void;
  screen: Screen;
  /** Presença registrada no servidor ("playing" = sessão aberta). */
  presence: "playing" | "exited";
  toast: string | null;
  /** Falha ao carregar a cidade (mostrada na tela inicial, com "Tentar de novo"). */
  loadError: string | null;
  busy: boolean;

  load(): Promise<void>;
  /** "Continuar": entra na cidade. */
  enter(): Promise<void>;
  /** "Sair" pelo menu (só sem foco): sincroniza as obras e guarda a sequência. */
  exit(): Promise<void>;
  /** "Novo jogo": cidade nova, mesma sequência de foco. */
  newGame(): Promise<void>;
  /** Fundação: escolhe a região climática da cidade. */
  chooseRegion(regionId: string, difficulty?: "facil" | "medio" | "dificil", name?: string, map?: MapOptions): Promise<boolean>;
  dismissDisaster(): void;
  /** Troca de conta: descarta a fila local e recarrega a cidade do novo usuário. */
  reset(): Promise<void>;
  setTool(tool: Tool): void;
  /** Passeio durante o foco: a câmera acompanha um carro ou pedestre pelas ruas. */
  tour: Tour;
  setTour(tour: Tour): void;
  setOverlay(overlay: Overlay): void;
  clickTile(x: number, y: number): void;
  selectArea(x0: number, y0: number, x1: number, y1: number): void;
  /** Aplica um comando localmente e o enfileira para o servidor. */
  queue(cmd: Command): boolean;
  startFocus(): Promise<void>;
  completeFocus(): Promise<void>;
  abandonFocus(): Promise<void>;
  skipBreak(): void;
  /** Abre a pausa de planejamento (o foco começa sozinho quando ela acaba). */
  enterBreak(): void;
  dismissReport(): void;
  showToast(msg: string): void;
}

async function call(path: string, body?: unknown, retried = false): Promise<ServerSnapshot & { status: number }> {
  await ensureSession();
  const res = await fetch(path, {
    method: path === "/api/city" ? "GET" : "POST",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  // Sessão expirada/removida: cria outra e tenta uma vez mais.
  if (res.status === 401 && !retried) return call(path, body, true);
  // Resposta que não é JSON (ex.: página de erro da hospedagem) vira só o status.
  const data = await res.json().catch(() => ({}));
  return { ...data, status: res.status };
}

/** Comandos de mapa: com "confirmar obras" ligado, ficam num rascunho até o jogador confirmar. */
const MAP_COMMANDS = new Set<Command["type"]>(["build", "wire", "pipe", "zone", "demolish", "terraform"]);

/** Celular/tablet (toque) começa com a confirmação ligada: um toque errado não vira obra. */
const defaultConfirm = () => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches;

function derive(serverState: CityState | null, pending: Command[], draft: Command[] = []) {
  if (!serverState) return { city: null, pending, draft: [] as Command[] };
  const all = [...pending, ...draft];
  const { state, rejected } = applyCommands(serverState, all);
  if (!rejected.length) return { city: state, pending, draft };
  // Descarta o que ficou inválido (ex.: estado do servidor mudou).
  const bad = new Set(rejected.map((r) => r.index));
  return {
    city: state,
    pending: pending.filter((_, i) => !bad.has(i)),
    draft: draft.filter((_, i) => !bad.has(pending.length + i)),
  };
}

export const useGame = create<GameStore>()(
  persist(
    (set, get) => {
      /** Pausa (planejamento): o próximo foco começa sozinho quando ela acaba. */
      const beginBreak = (cfg: ServerConfig | null, state: CityState | null, long = false) => {
        // Golpe: o jogo acabou, não há mais pausa nem foco.
        if (state?.ended) {
          set({ phase: "idle", endsAt: null });
          schedulePush(null);
          return;
        }
        // Cidade ainda não fundada: a pausa espera (sem relógio) até a região ser escolhida.
        if (state && !state.regionId) {
          set({ phase: "break", endsAt: null });
          return;
        }
        const secs = cfg ? (long ? cfg.longBreakSeconds : cfg.breakSeconds) : 300;
        set({ phase: "break", endsAt: Date.now() + secs * 1000, breakStartedAt: Date.now(), waiting: false });
        // Aviso no celular quando a pausa acabar, mesmo com o app fechado.
        schedulePush("break", secs * 1000);
      };

      const accept = (snap: ServerSnapshot, pending: Command[] = get().pending) => {
        const clockSkew = snap.serverNow - Date.now();
        const phase: Phase = snap.activeCycle ? "focus" : get().phase === "focus" ? "idle" : get().phase;
        snap.state = migrateState(snap.state);
        if (snap.disaster) set({ disaster: snap.disaster });
        if (snap.presence) set({ presence: snap.presence });
        set({
          serverState: snap.state,
          config: snap.config,
          clockSkew,
          phase: phase === "loading" ? "idle" : phase,
          endsAt: snap.activeCycle ? snap.activeCycle.endsAt - clockSkew : phase === "break" ? get().endsAt : null,
          ...derive(snap.state, pending),
          draft: [],
        });
        // O servidor concluiu um ciclo por conta própria (celular bloqueado até o fim do foco):
        // mostra o jornal e começa a pausa, como se o app tivesse visto o fim do foco.
        if (snap.report && !snap.activeCycle) {
          set({ report: snap.report, lastReport: snap.report });
          beginBreak(snap.config, snap.state, snap.state.cyclesCompleted % snap.config.longBreakEvery === 0);
        }
      };

      return {
        serverState: null,
        pending: [],
        draft: [],
        confirmMode: defaultConfirm(),
        setConfirmMode(on) {
          // Desligar com obras propostas confirma o que já está na tela.
          if (!on) get().confirmDraft();
          set({ confirmMode: on });
        },
        confirmDraft() {
          const { draft, pending } = get();
          if (!draft.length) return;
          set({ pending: [...pending, ...draft], draft: [] });
        },
        cancelDraft() {
          const { serverState, pending } = get();
          set({ ...derive(serverState, pending), draft: [] });
        },
        undoDraft() {
          const { serverState, pending, draft } = get();
          set(derive(serverState, pending, draft.slice(0, -1)));
        },
        city: null,
        phase: "loading",
        endsAt: null,
        breakStartedAt: 0,
        // Abrir ou recarregar a página já é presença.
        lastInput: Date.now(),
        markInput() {
          const now = Date.now();
          if (now - get().lastInput > 2000) set({ lastInput: now });
        },
        waiting: false,
        breakEnded() {
          const { lastInput, breakStartedAt } = get();
          if (lastInput >= breakStartedAt) {
            void get().startFocus();
            return true;
          }
          set({ waiting: true, endsAt: null });
          return false;
        },
        clockSkew: 0,
        config: null,
        tool: "road",
        overlay: "none",
        report: null,
        lastReport: null,
        disaster: null,
        tutorialOpen: false,
        setTutorialOpen(open) {
          set({ tutorialOpen: open });
        },
        screen: "menu",
        presence: "exited",
        toast: null,
        loadError: null,
        busy: false,

        async load() {
          set({ loadError: null });
          try {
            // Nunca fica "carregando" para sempre: sem resposta em 20 s, mostra o erro e o botão de tentar de novo.
            const snap = await Promise.race([
              call("/api/city"),
              new Promise<never>((_, reject) => setTimeout(() => reject(new Error("O servidor demorou demais para responder")), 20_000)),
            ]);
            if (!snap.state) throw new Error(snap.error ?? `O servidor respondeu com erro (${snap.status})`);
            accept(snap);
            // Permissão já concedida antes: renova a assinatura de push deste navegador.
            void ensurePushSubscription();
            // Recarregou a página no meio de uma sessão: volta direto para a cidade.
            if (snap.presence === "playing" && !snap.disaster) set({ screen: "game" });
            const { phase, endsAt, screen } = get();
            if (screen === "game" && (phase === "idle" || (phase === "break" && endsAt && Date.now() > endsAt))) {
              beginBreak(snap.config, snap.state);
            }
          } catch (e) {
            const msg = (e as Error).message || "Sem conexão";
            if (!get().serverState) set({ loadError: msg });
            get().showToast(msg);
          }
        },

        async enter() {
          const snap = await call("/api/session/enter");
          if (snap.error) return get().showToast(snap.error);
          accept(snap);
          set({ screen: "game" });
          // Sessão nova: pausa de planejamento; o foco começa sozinho no fim dela.
          if (!snap.activeCycle && get().phase !== "break") beginBreak(snap.config, snap.state);
        },

        async exit() {
          if (get().phase === "focus") return get().showToast("Só é possível sair com o foco encerrado.");
          set({ busy: true });
          try {
            const snap = await call("/api/session/exit", { commands: get().pending });
            if (snap.code === "bad_queue") {
              const fresh = await call("/api/city");
              if (fresh.state) accept(fresh, []);
              set({ draft: [] });
              return get().showToast("As obras desta pausa não puderam ser enviadas e foram descartadas. Tente sair de novo.");
            }
            if (snap.error) return get().showToast(snap.error);
            accept(snap, []);
            set({ screen: "menu", phase: "idle", endsAt: null, report: null });
            // Saiu pelo menu: sem aviso de fim de pausa.
            schedulePush(null);
          } finally {
            set({ busy: false });
          }
        },

        async newGame() {
          if (get().phase === "focus") return get().showToast("Encerre o foco antes de começar outro jogo.");
          set({ busy: true });
          try {
            const snap = await call("/api/game/new");
            if (snap.error) return get().showToast(snap.error);
            accept(snap, []);
            set({ screen: "game", report: null });
            beginBreak(snap.config, snap.state);
          } finally {
            set({ busy: false });
          }
        },

        async chooseRegion(regionId, difficulty = "medio", name, map) {
          set({ busy: true });
          try {
            const snap = await call("/api/city/region", { regionId, difficulty, name, map });
            if (snap.error) {
              get().showToast(snap.error);
              return false;
            }
            accept(snap, []);
            // Fundou: agora sim começa a primeira pausa de planejamento, com relógio.
            beginBreak(snap.config, snap.state);
            return true;
          } finally {
            set({ busy: false });
          }
        },

        dismissDisaster() {
          set({ disaster: null });
        },

        async reset() {
          set({ serverState: null, city: null, pending: [], phase: "loading", endsAt: null, report: null });
          await get().load();
        },

        tour: "car",
        setTour(tour) {
          set({ tour });
        },
        setTool(tool) {
          // O cano mostra a visão subterrânea automaticamente.
          if (tool === "pipe") set({ tool, overlay: "water" });
          else set({ tool });
        },

        setOverlay(overlay) {
          set({ overlay });
        },

        queue(cmd) {
          const { city, phase } = get();
          if (!city) return false;
          if (phase === "focus") {
            get().showToast("Foco! A cidade só aceita obras na pausa.");
            return false;
          }
          if (get().pending.length + get().draft.length >= MAX_QUEUE) {
            get().showToast(`Limite de ${MAX_QUEUE} obras por pausa: comece o foco para enviá-las.`);
            return false;
          }
          // Materiais que faltam viram compra no mercado: o jogador vê quanto a falta custou.
          const quote = cmd.type === "build" ? quoteMaterials(city, buildCost(city, cmd.building, cmd.x, cmd.y).materials) : null;
          const r = applyCommand(city, cmd);
          if (!r.ok) {
            get().showToast(r.error);
            return false;
          }
          if (quote && quote.importCost > 0) {
            const what = quote.imports.map((m) => `${m.units} ${RESOURCES[m.res].icon} ${RESOURCES[m.res].name}`).join(", ");
            get().showToast(`Faltou ${what}: importado por $${quote.importCost}. Produzir na cidade sairia mais barato.`);
          }
          // Obras no mapa esperam a confirmação (se ligada); o resto (pesquisa, orçamento…) vale na hora.
          if (get().confirmMode && MAP_COMMANDS.has(cmd.type)) set({ draft: [...get().draft, cmd], city: r.state });
          else set({ pending: [...get().pending, cmd], city: r.state });
          return true;
        },

        clickTile(x, y) {
          const { tool, pending, serverState, city } = get();
          if (!tool || tool === "pan" || isAreaTool(tool)) return;
          if (tool === "demolish") {
            // Desfazer obra ainda não sincronizada: remove o comando da fila em vez de enfileirar demolição.
            const { draft } = get();
            // Construção grande: qualquer tile dela vale pelo prédio inteiro.
            const owner = city ? anchorAt(city, x, y) : undefined;
            const [ox, oy] = [owner?.x ?? x, owner?.y ?? y];
            const di = draft.findLastIndex((c) => c.type === "build" && c.x === ox && c.y === oy);
            const i = pending.findLastIndex((c) => c.type === "build" && c.x === ox && c.y === oy);
            const stillThere = !!owner;
            if (di >= 0 && stillThere) {
              set(derive(serverState, pending, draft.filter((_, j) => j !== di)));
              return;
            }
            if (i >= 0 && stillThere) {
              set(derive(serverState, pending.filter((_, j) => j !== i), draft));
              return;
            }
            // Na visão subterrânea, demolir remove o cano do tile.
            if (get().overlay === "water") get().queue({ type: "demolish", x, y, underground: true });
            else get().queue({ type: "demolish", x, y });
            return;
          }
          if (tool.startsWith("terra-")) {
            get().queue({ type: "terraform", action: tool.slice(6) as TerraformAction, x, y });
            return;
          }
          if (tool === "wire") get().queue({ type: "wire", x, y });
          else if (tool === "pipe") get().queue({ type: "pipe", x, y });
          else get().queue({ type: "build", building: tool as BuildingType, x, y });
        },

        selectArea(x0, y0, x1, y1) {
          const z = parseZoneTool(get().tool);
          if (z) get().queue({ type: "zone", zone: z.zone, dense: z.dense, x0, y0, x1, y1 });
        },

        async startFocus() {
          if (get().busy || get().serverState?.ended) return;
          if (get().draft.length) {
            get().showToast("Obras não confirmadas foram descartadas.");
            get().cancelDraft();
          }
          set({ busy: true });
          try {
            const snap = await call("/api/cycle/start", { commands: get().pending });
            if (snap.status === 409) {
              const fresh = await call("/api/city");
              accept(fresh);
              return;
            }
            if (snap.code === "bad_queue") {
              // Fila que o servidor não entende (ex.: salva por uma versão antiga do jogo):
              // descarta e sincroniza, em vez de tentar de novo para sempre.
              const fresh = await call("/api/city");
              if (fresh.state) accept(fresh, []);
              set({ draft: [] });
              throw new Error("As obras desta pausa não puderam ser enviadas e foram descartadas.");
            }
            if (snap.code === "not_founded") {
              set({ phase: "break", endsAt: null });
              throw new Error(snap.error);
            }
            if (snap.error) throw new Error(snap.error);
            accept(snap, []);
            set({ waiting: false });
            if (snap.rejected?.length) get().showToast(`${snap.rejected.length} obra(s) rejeitada(s) pelo servidor`);
            if (typeof Notification !== "undefined" && Notification.permission === "default") void enableNotifications();
            // Aviso no celular quando o foco acabar, mesmo com o app fechado (atraso medido no relógio do servidor).
            if (snap.activeCycle) schedulePush("focus", snap.activeCycle.endsAt - snap.serverNow);
          } catch (e) {
            get().showToast((e as Error).message || "Falha ao iniciar o ciclo");
          } finally {
            set({ busy: false });
          }
        },

        async completeFocus() {
          if (get().busy) return;
          set({ busy: true });
          try {
            const snap = await call("/api/cycle/complete");
            if (snap.status === 425) return; // relógio local adiantado; tenta de novo no próximo tick
            if (snap.error) {
              // O servidor não tem mais esse ciclo (ex.: já foi resolvido): sincroniza em vez de travar.
              const fresh = await call("/api/city");
              if (fresh.error) throw new Error(fresh.error);
              accept(fresh);
              if (!fresh.activeCycle && get().phase !== "break") beginBreak(fresh.config, fresh.state);
              return;
            }
            const cfg = snap.config;
            if (snap.lapsed) {
              accept(snap);
              beginBreak(cfg, snap.state);
              get().showToast("O foco acabou há mais de 15 min sem sinal do jogo: o ciclo não rendeu, mas não houve desastre.");
              return;
            }
            const long = snap.state.cyclesCompleted % cfg.longBreakEvery === 0;
            accept(snap);
            set({ report: snap.report ?? null, lastReport: snap.report ?? get().lastReport });
            beginBreak(cfg, snap.state, long);
          } catch (e) {
            get().showToast((e as Error).message || "Falha ao concluir o ciclo");
          } finally {
            set({ busy: false });
          }
        },

        async abandonFocus() {
          if (get().busy) return;
          set({ busy: true });
          try {
            const snap = await call("/api/cycle/abandon");
            if (snap.error) throw new Error(snap.error);
            accept(snap);
            beginBreak(snap.config, snap.state);
            get().showToast("Ciclo abandonado: a sequência caiu.");
          } catch (e) {
            get().showToast((e as Error).message);
          } finally {
            set({ busy: false });
          }
        },

        skipBreak() {
          void get().startFocus();
        },

        enterBreak() {
          beginBreak(get().config, get().serverState);
        },

        dismissReport() {
          set({ report: null });
        },

        showToast(msg) {
          set({ toast: msg });
          setTimeout(() => {
            if (get().toast === msg) set({ toast: null });
          }, 2500);
        },
      };
    },
    {
      name: "pomo-city",
      version: 2,
      // v1 → v2: a ferramenta "casa" deixou de existir (agora é zona residencial).
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Record<string, unknown>;
        return { ...p, tool: p.tool === "house" ? "zone-R-light" : p.tool } as never;
      },
      // Offline-first: só a fila da pausa e a fase ficam no navegador; o estado oficial vem do servidor.
      partialize: (s) => ({
        pending: s.pending,
        phase: s.phase === "break" ? "break" : "idle",
        endsAt: s.phase === "break" ? s.endsAt : null,
        tool: s.tool,
        overlay: s.overlay,
        confirmMode: s.confirmMode,
        tour: s.tour,
      }),
    },
  ),
);
