import { NextResponse } from "next/server";
import { adminAuthorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";

// DELETE /api/learn/<id>: stop using a learned answer (the revoke button on /board). Admin token only. The row stays, marked
// revoked, so the board and the event log still show what was taught; the next guest's question goes to the manager again.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

const json = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function DELETE(req: Request, { params }: Params) {
  if (!adminAuthorized(req.headers.get("authorization"))) return json(404, { ok: false, error: "not_found" });
  const { id } = await params;
  const done = nodContext().learn.revoke(id, "admin");
  return done ? json(200, { ok: true, id, revoked: true }) : json(404, { ok: false, error: "not_found" });
}
