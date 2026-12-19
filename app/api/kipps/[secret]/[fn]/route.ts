import { after, NextResponse } from "next/server";
import { refusal } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";
import { runFunction } from "@/src/kipps/functions";
import { refusedLine } from "@/src/kipps/refused-log";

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
  const why = refusal(secret, req.headers.get("x-nod-key"));
  if (why) {
    // One log line naming the failed part, a short user agent and the body's key names; no secret, no values (D55, D79).
    const keys: unknown = await req.json().catch(() => null);
    console.warn(refusedLine(fn, why, req.headers.get("user-agent"), keys));
    return json(404, { ok: false, error: "not_found" });
  }
  // A body that is not JSON goes to the runner as null: it answers bad_json (400) and records the call (D55).
  const body: unknown = await req.json().catch(() => null);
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

// Any other method answers 405 with one log line (method and function name only): Next.js would otherwise answer 405 without a
// trace, and a function stored with the wrong method in the Kipps dashboard would look like a call that never arrived (D77).
async function wrongMethod(req: Request, { params }: Params) {
  const { fn } = await params;
  console.warn(`nod: function call with method ${req.method} (only POST is served): ${/^[A-Za-z0-9_-]{1,40}$/.test(fn) ? fn : "?"}`);
  return NextResponse.json({ ok: false, error: "method_not_allowed" }, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
}
export const GET = wrongMethod;
export const PUT = wrongMethod;
export const PATCH = wrongMethod;
export const DELETE = wrongMethod;
