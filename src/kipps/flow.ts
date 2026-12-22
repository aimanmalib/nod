// The Kipps workflow builder flow kept as code (JG13, KJ14): kipps/flows/<name>.json holds the campaign settings and the
// builder's workflow graph with {campaign} {secret} {agent} {number} {voicebot} {manager} slots; scripts/kipps-flow.mjs fills them,
// asks Kipps to check the graph, saves it, and writes evidence. These helpers have no imports so that plain Node can load
// them from the script (type stripping) and vitest can test them.

export const FLOW_SLOTS = ["campaign", "secret", "agent", "number", "voicebot", "manager"] as const;
export type FlowIds = Record<(typeof FLOW_SLOTS)[number], string>;

type FlowNode = { id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> };
type FlowEdge = { id: string; source: string; target: string; sourceHandle?: string };
export type Workflow = { nodes: FlowNode[]; edges: FlowEdge[]; viewport?: unknown };
export type FlowFile = { name: string; campaign: Record<string, unknown>; paths: Record<string, string>; workflow: Workflow };
export type CheckResult = { can_save: boolean; can_start: boolean; issues: { node_id: string | null; severity: string; message: string }[] };

/** Every {slot} in the workflow replaced by its id; a slot with no id becomes "" (the builder then reports the step incomplete). */
export function fillWorkflow(workflow: Workflow, ids: Partial<FlowIds>): Workflow {
  const text = JSON.stringify(workflow).replace(/\{(\w+)\}/g, (all, slot: string) =>
    (FLOW_SLOTS as readonly string[]).includes(slot) ? JSON.stringify(ids[slot as keyof FlowIds] ?? "").slice(1, -1) : all,
  );
  return JSON.parse(text) as Workflow;
}

/** A path from the flow file with {campaign} filled. */
export const flowPath = (flow: FlowFile, key: string, campaign: string) => (flow.paths[key] ?? "").replace("{campaign}", campaign);

// Data keys that hold ids, secrets or numbers. Evidence keeps only whether they are set, never their values.
const PRIVATE_KEYS = new Set(["campaignUuid", "webhookSecret", "agentId", "numberId", "phoneNumber", "integrationId", "numberLabel", "notifyNumbers"]);

/** What the evidence file may hold about a saved graph: node kinds, names, settings and connections; ids only as set / unset. */
export function describeWorkflow(workflow: Workflow) {
  return {
    nodes: workflow.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      name: String(n.data.customName ?? n.type),
      settings: Object.fromEntries(Object.entries(n.data).filter(([k]) => !PRIVATE_KEYS.has(k) && k !== "label" && k !== "customName")),
      ids_set: Object.fromEntries(Object.entries(n.data).filter(([k]) => PRIVATE_KEYS.has(k)).map(([k, v]) => [k, v !== "" && v != null])),
    })),
    edges: workflow.edges.map((e) => ({ from: e.source, to: e.target, on: e.sourceHandle ?? null })),
  };
}

/** The check answer as evidence: the two flags and each issue's step and message (Kipps writes no ids into them). */
export const describeCheck = (c: CheckResult) => ({
  can_save: c.can_save,
  can_start: c.can_start,
  issues: c.issues.map((i) => ({ step: i.node_id, severity: i.severity, message: i.message })),
});

/** The same JSON whatever the key order (Kipps stores the graph as JSONB, which reorders object keys). */
export function sameJson(a: unknown, b: unknown): boolean {
  const canon = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(canon) : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])])) : x;
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}
