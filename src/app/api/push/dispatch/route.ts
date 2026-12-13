import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { dispatchDue, pushConfigured } from "@/server/push";

/**
 * Envia os avisos vencidos. Chamada a cada 30 s pelo pg_cron do Supabase (ver a migration
 * `20261212000000_push.sql`), com `Authorization: Bearer $PUSH_CRON_SECRET`.
 */
async function handler(req: Request) {
  const secret = process.env.PUSH_CRON_SECRET ?? process.env.CRON_SECRET ?? "";
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }
  if (!pushConfigured()) return NextResponse.json({ error: "VAPID não configurado" }, { status: 501 });
  return NextResponse.json(await dispatchDue());
}

export const POST = handler;
export const GET = handler;
export const dynamic = "force-dynamic";
