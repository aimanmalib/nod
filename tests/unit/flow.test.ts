import { readFileSync, existsSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { describeCheck, describeWorkflow, fillWorkflow, flowPath, sameJson, type FlowFile, type Workflow } from "@/src/kipps/flow";

// The Kipps workflow builder flow kept as code (JG13). The graph below is a frozen fixture, so these tests check the
// helpers' behaviour; the last block checks the SHAPE of the real flow file against what the builder's check accepted.

const GRAPH: Workflow = {
  nodes: [
    { id: "t", type: "apiTriggerNode", position: { x: 0, y: 0 }, data: { customName: "Start", campaignUuid: "{campaign}", webhookSecret: "{secret}" } },
    { id: "w", type: "whatsappNode", position: { x: 1, y: 0 }, data: { customName: "Remind", agentId: "{agent}", numberId: "{number}", templateName: "tpl_{lang}" } },
    { id: "c", type: "callNode", position: { x: 2, y: 0 }, data: { customName: "Call", agentId: "{voicebot}", delayMinutes: 5 } },
  ],
  edges: [
    { id: "e1", source: "t", target: "w" },
    { id: "e2", source: "w", target: "c", sourceHandle: "delivered" },
  ],
};
const IDS = { campaign: "camp-1", secret: "s3cr3t-value", agent: "agent-1", number: "num-1", voicebot: "" };

describe("fillWorkflow", () => {
  test("each known slot takes its id; an unknown {slot} stays as written; the input is not changed", () => {
    const out = fillWorkflow(GRAPH, IDS);
    expect(out.nodes[0].data).toMatchObject({ campaignUuid: "camp-1", webhookSecret: "s3cr3t-value" });
    expect(out.nodes[1].data).toMatchObject({ agentId: "agent-1", numberId: "num-1", templateName: "tpl_{lang}" });
    expect(GRAPH.nodes[0].data.campaignUuid).toBe("{campaign}");
  });

  test("an id that is empty or missing leaves the step empty, so the builder reports it incomplete", () => {
    expect(fillWorkflow(GRAPH, IDS).nodes[2].data.agentId).toBe("");
    expect(fillWorkflow(GRAPH, { campaign: "c" }).nodes[1].data.agentId).toBe("");
  });

  test("an id holding a quote or backslash cannot break the JSON", () => {
    expect(fillWorkflow(GRAPH, { ...IDS, agent: 'a"b\\c' }).nodes[1].data.agentId).toBe('a"b\\c');
  });
});

describe("evidence holds no ids or secrets", () => {
  test("describeWorkflow keeps kinds, names, settings and connections; ids only as set / unset", () => {
    const d = describeWorkflow(fillWorkflow(GRAPH, IDS));
    const text = JSON.stringify(d);
    for (const v of ["camp-1", "s3cr3t-value", "agent-1", "num-1"]) expect(text).not.toContain(v);
    expect(d.nodes[1]).toMatchObject({ type: "whatsappNode", name: "Remind", settings: { templateName: "tpl_{lang}" }, ids_set: { agentId: true, numberId: true } });
    expect(d.nodes[2].ids_set).toEqual({ agentId: false });
    expect(d.edges).toEqual([{ from: "t", to: "w", on: null }, { from: "w", to: "c", on: "delivered" }]);
  });

  test("describeCheck keeps the flags and each issue's step, severity and message", () => {
    const c = describeCheck({ can_save: true, can_start: false, issues: [{ node_id: "c", severity: "incomplete", message: "Choose a voice agent." }] });
    expect(c).toEqual({ can_save: true, can_start: false, issues: [{ step: "c", severity: "incomplete", message: "Choose a voice agent." }] });
  });
});

test("sameJson ignores key order (the saved graph comes back from JSONB reordered) but not values", () => {
  expect(sameJson({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 })).toBe(true);
  expect(sameJson({ a: 1, b: [1, 2] }, { a: 1, b: [2, 1] })).toBe(false);
});

describe("the flow file", () => {
  const flow = JSON.parse(readFileSync("kipps/flows/nod-manager-no-answer.json", "utf8")) as FlowFile & { campaign_goal_max: number };

  test("uses only the step kinds and step endings the Kipps builder's check accepted", () => {
    // Measured 17 Dec 2026 through POST workflow/check: unknown kinds are reported «not a known kind of step»; a whatsapp step
    // ends as sent, delivered, replied or failed.
    for (const n of flow.workflow.nodes) expect(["apiTriggerNode", "whatsappNode", "callNode"]).toContain(n.type);
    for (const e of flow.workflow.edges.filter((x) => x.sourceHandle)) expect(["sent", "delivered", "replied", "failed"]).toContain(e.sourceHandle);
    expect(flow.workflow.nodes.filter((n) => n.type === "apiTriggerNode")).toHaveLength(1);
  });

  test("every connection joins two steps of the graph, and every non-trigger step has one before it", () => {
    const ids = new Set(flow.workflow.nodes.map((n) => n.id));
    for (const e of flow.workflow.edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    for (const n of flow.workflow.nodes.filter((x) => x.type !== "apiTriggerNode")) expect(flow.workflow.edges.some((e) => e.target === n.id)).toBe(true);
  });

  test("the reminder template is one of kipps/templates, and the goal fits the limit Kipps enforces with an HTTP 500", () => {
    for (const n of flow.workflow.nodes.filter((x) => x.type === "whatsappNode")) expect(existsSync(`kipps/templates/${n.data.templateName}.json`)).toBe(true);
    expect(String(flow.campaign.campaign_goal).length).toBeLessThanOrEqual(flow.campaign_goal_max);
  });

  test("ids are slots, never values, so the file holds no org id or secret", () => {
    const filled = fillWorkflow(flow.workflow, { campaign: "C", secret: "S", agent: "A", number: "N", voicebot: "V" });
    expect(JSON.stringify(flow.workflow)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(JSON.stringify(filled)).not.toMatch(/\{(campaign|secret|agent|number|voicebot)\}/);
    expect(flowPath(flow, "check", "C")).toBe("/campaign/campaigns/C/workflow/check/");
  });
});

describe("the alert flow file (T4)", () => {
  const flow = JSON.parse(readFileSync("kipps/flows/nod-manager-alert.json", "utf8")) as FlowFile;
  const trigger = flow.workflow.nodes.find((n) => n.type === "apiTriggerNode")!;
  const notify = flow.workflow.nodes.find((n) => n.type === "whatsappNotificationNode")!;

  test("the webhook leads to one WhatsApp Notification from Kipps' own number, to the manager slot only", () => {
    expect(flow.workflow.nodes).toHaveLength(2);
    expect(flow.workflow.edges.map((e) => [e.source, e.target, e.sourceHandle])).toEqual([[trigger.id, notify.id, "success"]]);
    expect(notify.data).toMatchObject({ useKippsNumber: true, notifyNumbers: ["{manager}"] });
  });

  test("it holds no org id, secret or number, and evidence would not show the manager's number either", () => {
    expect(JSON.stringify(flow)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-|\d{8,}/);
    const filled = fillWorkflow(flow.workflow, { campaign: "C", secret: "S", manager: "the-number" });
    expect(JSON.stringify(filled)).toContain("the-number");
    expect(JSON.stringify(describeWorkflow(filled))).not.toContain("the-number");
  });

  test("every contact field the message reads is mapped by the trigger and sent by the server", () => {
    const cfg = JSON.parse(readFileSync("config/nod.json", "utf8")).kipps.alert as { fields: Record<string, string> };
    const read = [...JSON.stringify(notify.data.parameters).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]);
    const mapped = trigger.data.fieldMapping as { contactField: string; payloadField: string }[];
    expect(read.length).toBeGreaterThan(0);
    for (const f of read) {
      expect(mapped).toContainEqual({ contactField: f, payloadField: `custom_fields.${f}` });
      expect(Object.keys(cfg.fields)).toContain(f);
    }
  });
});
