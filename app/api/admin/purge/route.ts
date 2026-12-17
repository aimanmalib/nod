import { NextResponse } from "next/server";
import { adminAuthorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";
import { purgeGuestText } from "@/src/retention/purge";

// POST /api/admin/purge: wipe the text guests and judges typed (src/retention/purge.ts). Admin token only; anyone else gets
// the same 404 as an unknown path. Safe to repeat.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export function POST(req: Request) {
  if (!adminAuthorized(req.headers.get("authorization"))) return json(404, { ok: false, error: "not_found" });
  const ctx = nodContext();
  return json(200, { ok: true, ...purgeGuestText(ctx.db, ctx.log, ctx.now()) });
}
