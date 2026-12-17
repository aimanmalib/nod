import { NextResponse } from "next/server";
import { dueSteps } from "@/src/followup/runner";
import { adminAuthorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";

// GET /api/followup/due: the SLA ladder steps an n8n flow should send now (D-N16, n8n/nod-follow-up.json). Admin token only;
// without it the route looks missing. Each step carries the recipient's number, read at this moment and never stored.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: Request) {
  if (!adminAuthorized(req.headers.get("authorization"))) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE });
  const ctx = nodContext();
  return NextResponse.json({ ok: true, runner: ctx.nod.sla.runner, items: dueSteps(ctx) }, { headers: NO_STORE });
}
