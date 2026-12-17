import { NextResponse } from "next/server";
import { z } from "zod";
import { adminAuthorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";

// POST /api/followup/ack {id, ok, detail?}: what n8n did with one step from /api/followup/due (D-N16). Reporting the same step
// twice is safe: the first report stands and the answer says `already: true`. Admin token only.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: NO_STORE });

const body = z.object({ id: z.string().regex(/^fu_[a-p]{16}$/), ok: z.boolean(), detail: z.string().max(2000).optional() });

export async function POST(req: Request) {
  if (!adminAuthorized(req.headers.get("authorization"))) return json(404, { ok: false, error: "not_found" });
  let parsed;
  try {
    parsed = body.safeParse(await req.json());
  } catch {
    return json(400, { ok: false, error: "bad_json" });
  }
  if (!parsed.success) return json(400, { ok: false, error: "bad_request" });
  const r = nodContext().outbox.ack(parsed.data.id, parsed.data.ok, parsed.data.detail);
  if (!r.ok) return json(404, { ok: false, error: "not_found" });
  return json(200, { ok: true, id: r.item.id, status: r.item.ack_status, already: r.already });
}
