import { fail, route } from "@/server/api";
import { kickDispatcher, parseSchedule, pushConfigured, pushStore } from "@/server/push";

/**
 * Agenda o aviso do fim do foco/pausa: `{ kind: "focus" | "break", inMs }`. Substitui o aviso
 * anterior do jogador. `{ kind: null }` cancela (ex.: saiu pelo menu).
 */
export const POST = route(async (id, req) => {
  if (!pushConfigured()) return new Response(null, { status: 204 });
  const job = parseSchedule(await req.json().catch(() => null), Date.now());
  if (job === "invalid") return fail(400, "Aviso inválido");
  await pushStore().setJob(id, job);
  void kickDispatcher();
  return new Response(null, { status: 204 });
});
