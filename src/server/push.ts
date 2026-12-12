import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { sendNotification } from "web-push";
import { supabaseEnabled } from "@/lib/supabase/env";
import { adminClient } from "@/lib/supabase/server";
import { RETURN_AFTER_FOCUS_MS } from "./presence";

/**
 * Notificações no celular com o app fechado (Web Push).
 *
 * O navegador registra uma assinatura de push (`/api/push/subscribe`). Ao começar um foco ou uma
 * pausa, o jogo agenda um aviso para o fim dela (`/api/push/schedule`). Cada jogador tem no máximo
 * um aviso pendente: agendar de novo substitui o anterior, e sair pelo menu cancela. Quem envia é
 * `/api/push/dispatch`, chamada a cada 30 s pelo pg_cron do Supabase (e, num servidor Node que fica
 * ligado, por um timer no próprio processo).
 */

export type PushKind = "focus" | "break";
export const PUSH_KINDS: readonly PushKind[] = ["focus", "break"];

export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushJob {
  playerId: string;
  kind: PushKind;
  fireAt: number;
}

/** O aviso é o mesmo `tag` da notificação local: se o app estiver aberto, um substitui o outro. */
export const PUSH_TAG = "pomo-cycle";

const returnMin = Math.round(RETURN_AFTER_FOCUS_MS / 60_000);
export const PUSH_MESSAGES: Record<PushKind, { title: string; body: string }> = {
  focus: {
    title: "🍅 Foco concluído!",
    body: `Volte ao POMO-CITY em até ${returnMin} min para o ciclo render. Depois é hora da pausa.`,
  },
  break: {
    title: "☕ A pausa acabou",
    body: "Hora de focar: abra o POMO-CITY para começar o próximo ciclo.",
  },
};

/** Maior espera aceita para um aviso (a pausa longa tem 15 min; folga para focos configurados maiores). */
export const MAX_DELAY_MS = 3 * 60 * 60 * 1000;
/** Aviso que venceu há mais que isto (cron parado, servidor fora) não é mais enviado. */
export const STALE_MS = 10 * 60 * 1000;

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
export function pushConfigured(): boolean {
  return Boolean(VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

/** Valida a assinatura vinda do navegador (`PushSubscription.toJSON()`). */
export function parseSubscription(raw: unknown): PushSubscriptionJSON | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const keys = r.keys as Record<string, unknown> | undefined;
  if (typeof r.endpoint !== "string" || r.endpoint.length > 1024) return null;
  try {
    if (new URL(r.endpoint).protocol !== "https:") return null;
  } catch {
    return null;
  }
  if (!keys || typeof keys.p256dh !== "string" || typeof keys.auth !== "string") return null;
  if (keys.p256dh.length > 256 || keys.auth.length > 256) return null;
  return { endpoint: r.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/** `{ kind, inMs }` → aviso; `{ kind: null }` cancela. O atraso vem do cliente (sem depender do relógio dele). */
export function parseSchedule(raw: unknown, now: number): { kind: PushKind; fireAt: number } | null | "invalid" {
  if (!raw || typeof raw !== "object") return "invalid";
  const r = raw as Record<string, unknown>;
  if (r.kind === null) return null;
  if (typeof r.kind !== "string" || !PUSH_KINDS.includes(r.kind as PushKind)) return "invalid";
  if (typeof r.inMs !== "number" || !Number.isFinite(r.inMs)) return "invalid";
  const inMs = Math.min(MAX_DELAY_MS, Math.max(0, Math.round(r.inMs)));
  return { kind: r.kind as PushKind, fireAt: now + inMs };
}

// ───────────────────────── Armazenamento ─────────────────────────

export interface PushStore {
  addSubscription(playerId: string, sub: PushSubscriptionJSON): Promise<void>;
  removeSubscription(endpoint: string): Promise<void>;
  subscriptions(playerId: string): Promise<PushSubscriptionJSON[]>;
  setJob(playerId: string, job: { kind: PushKind; fireAt: number } | null): Promise<void>;
  /** Remove e devolve os avisos vencidos: cada um é entregue a um só disparo. */
  claimDue(now: number): Promise<PushJob[]>;
  nextFireAt(): Promise<number | null>;
}

class SupabasePushStore implements PushStore {
  async addSubscription(playerId: string, sub: PushSubscriptionJSON) {
    const { error } = await adminClient()
      .from("push_subscriptions")
      .upsert({ endpoint: sub.endpoint, player_id: playerId, p256dh: sub.keys.p256dh, auth: sub.keys.auth });
    if (error) throw new Error(`push_subscriptions.upsert: ${error.message}`);
  }
  async removeSubscription(endpoint: string) {
    const { error } = await adminClient().from("push_subscriptions").delete().eq("endpoint", endpoint);
    if (error) console.error("push_subscriptions.delete", error.message);
  }
  async subscriptions(playerId: string) {
    const { data, error } = await adminClient().from("push_subscriptions").select("endpoint, p256dh, auth").eq("player_id", playerId);
    if (error) throw new Error(`push_subscriptions.select: ${error.message}`);
    return (data ?? []).map((r) => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }));
  }
  async setJob(playerId: string, job: { kind: PushKind; fireAt: number } | null) {
    const db = adminClient().from("push_jobs");
    const { error } = job
      ? await db.upsert({ player_id: playerId, kind: job.kind, fire_at: new Date(job.fireAt).toISOString() })
      : await db.delete().eq("player_id", playerId);
    if (error) throw new Error(`push_jobs: ${error.message}`);
  }
  async claimDue(now: number) {
    // DELETE ... RETURNING é atômico: dois disparos simultâneos nunca pegam o mesmo aviso.
    const { data, error } = await adminClient()
      .from("push_jobs")
      .delete()
      .lte("fire_at", new Date(now).toISOString())
      .select("player_id, kind, fire_at");
    if (error) throw new Error(`push_jobs.claim: ${error.message}`);
    return (data ?? []).map((r) => ({ playerId: r.player_id, kind: r.kind as PushKind, fireAt: Date.parse(r.fire_at) }));
  }
  async nextFireAt() {
    const { data } = await adminClient().from("push_jobs").select("fire_at").order("fire_at").limit(1).maybeSingle();
    return data ? Date.parse(data.fire_at) : null;
  }
}

interface PushFile {
  subs: Record<string, PushSubscriptionJSON & { playerId: string }>;
  jobs: Record<string, { kind: PushKind; fireAt: number }>;
}

/** Modo local (sem Supabase): um arquivo em .data/. */
export class FilePushStore implements PushStore {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file = path.join(process.cwd(), ".data", "push.json")) {}

  private async read(): Promise<PushFile> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8"));
    } catch {
      return { subs: {}, jobs: {} };
    }
  }
  /** Leitura-alteração-gravação em série (evita perder avisos com requisições simultâneas). */
  private update<T>(fn: (d: PushFile) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const d = await this.read();
      const out = fn(d);
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(this.file, JSON.stringify(d));
      return out;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
  addSubscription(playerId: string, sub: PushSubscriptionJSON) {
    return this.update((d) => void (d.subs[sub.endpoint] = { ...sub, playerId }));
  }
  removeSubscription(endpoint: string) {
    return this.update((d) => void delete d.subs[endpoint]);
  }
  async subscriptions(playerId: string) {
    const d = await this.read();
    return Object.values(d.subs)
      .filter((s) => s.playerId === playerId)
      .map(({ endpoint, keys }) => ({ endpoint, keys }));
  }
  setJob(playerId: string, job: { kind: PushKind; fireAt: number } | null) {
    return this.update((d) => {
      if (job) d.jobs[playerId] = job;
      else delete d.jobs[playerId];
    });
  }
  claimDue(now: number) {
    return this.update((d) => {
      const due: PushJob[] = [];
      for (const [playerId, j] of Object.entries(d.jobs)) {
        if (j.fireAt <= now) {
          due.push({ playerId, ...j });
          delete d.jobs[playerId];
        }
      }
      return due;
    });
  }
  async nextFireAt() {
    const times = Object.values((await this.read()).jobs).map((j) => j.fireAt);
    return times.length ? Math.min(...times) : null;
  }
}

let storeInstance: PushStore | null = null;
export function pushStore(): PushStore {
  storeInstance ??= supabaseEnabled ? new SupabasePushStore() : new FilePushStore();
  return storeInstance;
}

// ───────────────────────── Envio ─────────────────────────

export type Sender = (sub: PushSubscriptionJSON, payload: string) => Promise<void>;

const webPushSender: Sender = async (sub, payload) => {
  await sendNotification(sub, payload, {
    // TTL curto: um aviso de fim de foco entregue uma hora depois só atrapalha.
    TTL: 15 * 60,
    urgency: "high",
    vapidDetails: {
      subject: process.env.VAPID_SUBJECT || "mailto:contato@pomo-city.app",
      publicKey: VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY ?? "",
    },
  });
};

/** Envia os avisos vencidos. Assinaturas que o serviço de push diz que expiraram são apagadas. */
export async function dispatchDue(now = Date.now(), store: PushStore = pushStore(), send: Sender = webPushSender) {
  const due = await store.claimDue(now);
  let sent = 0;
  let skipped = 0;
  for (const job of due) {
    if (now - job.fireAt > STALE_MS) {
      skipped++;
      continue;
    }
    const msg = PUSH_MESSAGES[job.kind];
    const payload = JSON.stringify({ ...msg, tag: PUSH_TAG, kind: job.kind, url: "/" });
    for (const sub of await store.subscriptions(job.playerId)) {
      try {
        await send(sub, payload);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await store.removeSubscription(sub.endpoint);
        else console.error("push.send", status ?? "", (e as Error).message);
      }
    }
  }
  return { due: due.length, sent, skipped };
}

// Timer no processo: num servidor Node que fica ligado (dev, `next start`, modo local),
// envia na hora certa sem depender do cron. Na Vercel quem envia é o pg_cron.
let timer: ReturnType<typeof setTimeout> | null = null;
export async function kickDispatcher(store: PushStore = pushStore()) {
  if (process.env.VERCEL || !pushConfigured()) return;
  const next = await store.nextFireAt().catch(() => null);
  if (timer) clearTimeout(timer);
  timer = null;
  if (next === null) return;
  const delay = Math.min(Math.max(0, next - Date.now()) + 250, 2 ** 31 - 1);
  timer = setTimeout(() => {
    timer = null;
    void dispatchDue()
      .catch((e) => console.error("push.dispatch", (e as Error).message))
      .finally(() => void kickDispatcher(store));
  }, delay);
  timer.unref?.();
}
