import { fail, route } from "@/server/api";
import { parseSubscription, pushConfigured, pushStore } from "@/server/push";

/** Guarda a assinatura de push deste navegador (POST) ou a remove (DELETE). */
export const POST = route(async (id, req) => {
  if (!pushConfigured()) return fail(501, "Notificações push não configuradas neste servidor", { code: "push_off" });
  const sub = parseSubscription(await req.json().catch(() => null));
  if (!sub) return fail(400, "Assinatura inválida");
  await pushStore().addSubscription(id, sub);
  return new Response(null, { status: 204 });
});

export const DELETE = route(async (_id, req) => {
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") await pushStore().removeSubscription(body.endpoint);
  return new Response(null, { status: 204 });
});
