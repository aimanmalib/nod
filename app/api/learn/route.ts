import { NextResponse } from "next/server";
import { adminAuthorized } from "@/src/kipps/auth";
import { nodContext } from "@/src/kipps/desk";

// GET /api/learn: every answer a manager taught, newest first, revoked ones included (for /board). Admin token only;
// anything else answers 404 like an unknown path.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export function GET(req: Request) {
  if (!adminAuthorized(req.headers.get("authorization"))) return NextResponse.json({ ok: false, error: "not_found" }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true, answers: nodContext().learn.list() }, { headers: NO_STORE });
}
