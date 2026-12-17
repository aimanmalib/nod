import { NextResponse } from "next/server";
import { readBoard } from "@/src/board/read";
import { nodContext } from "@/src/kipps/desk";

// GET /api/board: what /board shows, read from the desk's SQLite file. The page polls it (config/nod.json board.poll_ms).
// Read only and public: no names, numbers or chat text (src/board/read.ts).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const headers = { "Cache-Control": "no-store" };
  try {
    return NextResponse.json(readBoard(nodContext()), { headers });
  } catch (e) {
    console.error("nod: board read failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "board_unavailable" }, { status: 503, headers });
  }
}
