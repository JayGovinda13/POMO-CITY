import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dispatchDue, FilePushStore, MAX_DELAY_MS, parseSchedule, parseSubscription, PUSH_TAG, STALE_MS, type PushSubscriptionJSON } from "./push";

const sub = (n: number): PushSubscriptionJSON => ({ endpoint: `https://push.example.com/${n}`, keys: { p256dh: "p", auth: "a" } });
const store = () => new FilePushStore(path.join(mkdtempSync(path.join(tmpdir(), "push-")), "push.json"));

describe("parseSubscription", () => {
  it("aceita a assinatura do navegador e recusa lixo", () => {
    expect(parseSubscription(sub(1))).toEqual(sub(1));
    expect(parseSubscription({ endpoint: "http://x.com", keys: { p256dh: "p", auth: "a" } })).toBeNull();
    expect(parseSubscription({ endpoint: "https://x.com" })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
});

describe("parseSchedule", () => {
  it("usa o relógio do servidor e limita o atraso", () => {
    expect(parseSchedule({ kind: "focus", inMs: 1500_000 }, 1000)).toEqual({ kind: "focus", fireAt: 1501_000 });
    expect(parseSchedule({ kind: "break", inMs: -5 }, 1000)).toEqual({ kind: "break", fireAt: 1000 });
    expect(parseSchedule({ kind: "break", inMs: 1e12 }, 0)).toEqual({ kind: "break", fireAt: MAX_DELAY_MS });
    expect(parseSchedule({ kind: null }, 0)).toBeNull();
    expect(parseSchedule({ kind: "x", inMs: 1 }, 0)).toBe("invalid");
    expect(parseSchedule({ kind: "focus" }, 0)).toBe("invalid");
  });
});

describe("dispatchDue", () => {
  it("envia só os avisos vencidos, uma vez, a todos os aparelhos do jogador", async () => {
    const s = store();
    await s.addSubscription("p1", sub(1));
    await s.addSubscription("p1", sub(2));
    await s.addSubscription("p2", sub(3));
    await s.setJob("p1", { kind: "focus", fireAt: 1000 });
    await s.setJob("p2", { kind: "break", fireAt: 5000 });
    const sent: [string, { title: string; tag: string; kind: string }][] = [];
    const send = async (x: PushSubscriptionJSON, payload: string) => void sent.push([x.endpoint, JSON.parse(payload)]);

    expect(await dispatchDue(2000, s, send)).toEqual({ due: 1, sent: 2, skipped: 0 });
    expect(sent.map((x) => x[0])).toEqual([sub(1).endpoint, sub(2).endpoint]);
    expect(sent[0][1]).toMatchObject({ kind: "focus", tag: PUSH_TAG });
    expect(sent[0][1].title).toContain("Foco");
    // Já enviado: não repete.
    expect(await dispatchDue(3000, s, send)).toEqual({ due: 0, sent: 0, skipped: 0 });
    expect(await s.nextFireAt()).toBe(5000);
  });

  it("agendar de novo substitui o aviso anterior; null cancela", async () => {
    const s = store();
    await s.addSubscription("p1", sub(1));
    await s.setJob("p1", { kind: "focus", fireAt: 1000 });
    await s.setJob("p1", { kind: "break", fireAt: 2000 });
    const kinds: string[] = [];
    await dispatchDue(1500, s, async (_x, p) => void kinds.push(JSON.parse(p).kind));
    expect(kinds).toEqual([]);
    await dispatchDue(2500, s, async (_x, p) => void kinds.push(JSON.parse(p).kind));
    expect(kinds).toEqual(["break"]);
    await s.setJob("p1", { kind: "focus", fireAt: 3000 });
    await s.setJob("p1", null);
    expect(await s.nextFireAt()).toBeNull();
  });

  it("descarta aviso velho demais e apaga assinatura expirada", async () => {
    const s = store();
    await s.addSubscription("p1", sub(1));
    await s.addSubscription("p2", sub(2));
    await s.setJob("p1", { kind: "focus", fireAt: 0 });
    expect(await dispatchDue(STALE_MS + 1, s, async () => {})).toEqual({ due: 1, sent: 0, skipped: 1 });

    await s.setJob("p2", { kind: "break", fireAt: 0 });
    const gone = Object.assign(new Error("Gone"), { statusCode: 410 });
    await dispatchDue(10, s, async () => {
      throw gone;
    });
    expect(await s.subscriptions("p2")).toEqual([]);
    expect(await s.subscriptions("p1")).toEqual([sub(1)]);
  });
});
