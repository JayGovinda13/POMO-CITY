"use client";

/**
 * Lado do navegador das notificações com o app fechado: registra o service worker, assina o push
 * e agenda o aviso do fim do foco/pausa no servidor. Tudo é "melhor esforço": sem suporte, sem
 * permissão ou sem as chaves VAPID, nada quebra; só não há aviso com o app fechado.
 */

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
export const NOTIFY_TAG = "pomo-cycle";

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    typeof Notification !== "undefined"
  );
}

/** iPhone/iPad só recebem push com o jogo instalado na tela de início (iOS 16.4+). */
export function needsHomeScreenInstall(): boolean {
  if (typeof navigator === "undefined") return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in (globalThis.navigator ?? {}))) return Promise.resolve(null);
  registration ??= navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .then(() => navigator.serviceWorker.ready)
    .catch(() => null);
  return registration;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

let subscribed: Promise<boolean> | null = null;

/** Com a permissão concedida, garante a assinatura de push e a envia ao servidor. */
export function ensurePushSubscription(): Promise<boolean> {
  if (!pushSupported() || !VAPID_PUBLIC_KEY || Notification.permission !== "granted") return Promise.resolve(false);
  subscribed ??= (async () => {
    const reg = await registerServiceWorker();
    if (!reg) return false;
    let sub = await reg.pushManager.getSubscription();
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok;
  })().catch(() => false);
  const p = subscribed;
  // Falhou: deixa tentar de novo na próxima vez.
  void p.then((ok) => {
    if (!ok && subscribed === p) subscribed = null;
  });
  return p;
}

/**
 * Pede a permissão (precisa vir de um toque do jogador no iPhone) e assina o push.
 * Devolve a permissão final.
 */
export async function enableNotifications(): Promise<NotificationPermission | "unsupported"> {
  if (typeof Notification === "undefined") return "unsupported";
  let perm = Notification.permission;
  if (perm === "default") perm = await Notification.requestPermission().catch(() => "default" as const);
  if (perm === "granted") await ensurePushSubscription();
  return perm;
}

/** Agenda o aviso do fim do foco/pausa (substitui o anterior). `null` cancela. */
export function schedulePush(kind: "focus" | "break" | null, inMs = 0): void {
  if (!VAPID_PUBLIC_KEY || typeof fetch === "undefined") return;
  const send = () =>
    fetch("/api/push/schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kind ? { kind, inMs: Math.max(0, Math.round(inMs)) } : { kind: null }),
      keepalive: true,
    }).catch(() => {});
  // Garante a assinatura antes de agendar (sem permissão, agendar não custa nada e não avisa).
  if (kind) void ensurePushSubscription().finally(send);
  else void send();
}

/**
 * Notificação local (app aberto). Usa o service worker quando dá: no Android, `new Notification`
 * não funciona, e o mesmo `tag` faz o aviso local e o push virarem uma notificação só.
 */
export async function showLocalNotification(title: string, body: string): Promise<void> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const reg = await registerServiceWorker();
    if (reg) return await reg.showNotification(title, { body, tag: NOTIFY_TAG, icon: "/icons/icon-192.png" });
    new Notification(title, { body, tag: NOTIFY_TAG });
  } catch {}
}
