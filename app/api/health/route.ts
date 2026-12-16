import { NextResponse } from "next/server";
import pkg from "@/package.json";
import { nodContext } from "@/src/kipps/desk";
import { health } from "@/src/kipps/health";

// GET /api/health: 200 when the desk can read its data, 503 when it cannot. The public pages work either way.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    const h = health(nodContext());
    return NextResponse.json({ ...h, version: pkg.version }, { status: h.ok ? 200 : 503, headers });
  } catch (e) {
    console.error("nod: health check failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, version: pkg.version }, { status: 503, headers });
  }
}
