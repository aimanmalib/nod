import { after, NextResponse } from "next/server";
import { authorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";
import { runFunction } from "@/src/kipps/functions";

// POST /api/kipps/<secret>/<function>: the API functions of the Kipps agent (PRD §5.2). A wrong secret answers 404 like an
// unknown path. Query parameters and headers go along so the sender's number can be found where Kipps puts it (D53).
// The answer goes back first; a manager's card is sent afterwards (after()), so Kipps gets its reply in time.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ secret: string; fn: string }> };

const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request, { params }: Params) {
  const { secret, fn } = await params;
  if (!authorized(secret, req.headers.get("x-nod-key"))) return json(404, { ok: false, error: "not_found" });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "bad_json", detail: "the body must be a JSON object" });
  }
  let ctx;
  try {
    ctx = nodContext();
  } catch (e) {
    console.error("nod: the desk is not available:", e instanceof Error ? e.message : e);
    return json(503, { ok: false, error: "desk_unavailable", handover: true });
  }
  const r = await runFunction(ctx, fn, body, { query: new URL(req.url).searchParams, headers: req.headers });
  if (r.later) after(r.later);
  return json(r.status, r.body);
}
