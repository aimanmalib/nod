import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { ladderAction } from "@/src/config/schema";

// n8n/nod-follow-up.json (D-N16) is checked without an n8n server: it parses, every node type was measured in the published
// packages (evidence/n8n/node-types.json), every Nod URL is a route in app/api, every Kipps URL is the configured one, every
// ladder step has a branch, and credentials are references by name only.

const root = process.cwd();
const wf = JSON.parse(readFileSync(join(root, "n8n/nod-follow-up.json"), "utf8"));
const measured = JSON.parse(readFileSync(join(root, "evidence/n8n/node-types.json"), "utf8"));
type Node = { name: string; type: string; parameters: Record<string, any>; credentials?: Record<string, { id: string; name: string }> };
const nodes: Node[] = wf.nodes;
const byName = new Map(nodes.map((n) => [n.name, n]));

describe("n8n follow-up flow", () => {
  test("every node type exists in the measured packages", () => {
    const known = new Set([...Object.keys(measured.core_package.node_types), measured.kipps_package.node_type]);
    for (const n of nodes) expect(known, n.name).toContain(n.type);
    expect(nodes.some((n) => n.type === measured.kipps_package.node_type)).toBe(true);
  });

  test("names are unique and every connection points at a node", () => {
    expect(byName.size).toBe(nodes.length);
    for (const [from, out] of Object.entries<any>(wf.connections)) {
      expect(byName.has(from), from).toBe(true);
      for (const branch of out.main) for (const c of branch) expect(byName.has(c.node), c.node).toBe(true);
    }
  });

  test("the switch has one branch per ladder step, each reaching a sender and then the ack", () => {
    const sw = nodes.find((n) => n.type === "n8n-nodes-base.switch")!;
    const keys = sw.parameters.rules.values.map((r: any) => r.outputKey);
    expect([...keys].sort()).toEqual([...ladderAction.options].sort());
    const branches: { node: string }[][] = wf.connections[sw.name].main;
    expect(branches).toHaveLength(keys.length);
    const ack = nodes.find((n) => String(n.parameters.url).endsWith("/api/followup/ack"))!;
    for (const [b] of branches) expect(wf.connections[b.node].main[0][0].node).toBe(ack.name);
  });

  test("every Nod URL is a route that exists; every Kipps URL is the configured one", () => {
    const k = settings.nod.kipps;
    for (const n of nodes) {
      const url = n.parameters.url;
      if (!url) continue;
      const u = new URL(url);
      if (u.pathname.startsWith("/api/")) expect(existsSync(join(root, "app", u.pathname, "route.ts")), url).toBe(true);
      else expect(url).toBe(k.base_url + k.paths.send_template);
    }
    const voice = nodes.find((n) => n.type === measured.kipps_package.node_type)!;
    expect(voice.parameters.agentType).toBe("voiceAgent");
    for (const p of Object.keys(voice.parameters).filter((p) => p !== "agentType")) expect(measured.kipps_package.voice_parameters).toContain(p);
  });

  test("credentials are references by name only; no key, token or number in the file", () => {
    for (const n of nodes) for (const c of Object.values(n.credentials ?? {})) expect(c).toEqual({ id: "", name: expect.any(String) });
    const kipps = nodes.filter((n) => n.credentials?.[measured.kipps_package.credential]);
    expect(kipps.length).toBeGreaterThan(0);
    const raw = JSON.stringify(wf);
    expect(raw).not.toMatch(/Api-Key\s+\w|Bearer\s+\w|apiKey"\s*:/);
    expect(raw).not.toMatch(/\+?\d[\d -]{9,}\d/);
  });

  test("senders keep going on a Kipps error so the ack can report it", () => {
    const senders = nodes.filter((n) => n.credentials?.[measured.kipps_package.credential]);
    for (const n of senders) expect((n as any).onError, n.name).toBe("continueRegularOutput");
  });
});
