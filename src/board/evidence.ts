import suite from "@/evidence/suite/offline-202612171836.json";

// The scenario suite's escalation recall for the board's KPI (PRD §5.10). The number comes from the evidence file the suite
// wrote, bundled at build time (the running container has no evidence/ folder). When the suite is run again and a newer
// evidence/suite file is committed, point the import above at it; a unit test fails when a newer file exists.

export const SUITE_FILE = "evidence/suite/offline-202612171836.json";

export type Recall = { escalated: number; must: number; file: string; at: string };

export function suiteRecall(): Recall | null {
  const r = (suite as { escalation_recall?: { must_escalate?: number; escalated?: number }; at?: string }).escalation_recall;
  if (!r || typeof r.must_escalate !== "number" || typeof r.escalated !== "number") return null;
  return { escalated: r.escalated, must: r.must_escalate, file: SUITE_FILE, at: String((suite as { at?: string }).at ?? "") };
}
