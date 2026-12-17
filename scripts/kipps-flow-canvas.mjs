// Draws kipps/flows/nod-manager-no-answer.json as a canvas picture: docs/img/kipps-flow.svg. Steps, positions, settings
// and connections come from the flow file and the check line from evidence/flow/<name>.json (what Kipps answered), so the
// picture cannot drift from either. This is a drawing of the saved graph, not a screenshot of the Kipps dashboard.
// `node scripts/kipps-flow-canvas.mjs`; the PNG beside it is a browser screenshot of this SVG. Colours = design/tokens.json.
import { readFileSync, writeFileSync } from "node:fs";

const at = (p) => new URL(`../${p}`, import.meta.url);
const flow = JSON.parse(readFileSync(at("kipps/flows/nod-manager-no-answer.json"), "utf8"));
const evidence = JSON.parse(readFileSync(at(`evidence/flow/${flow.name}.json`), "utf8"));
const tokens = JSON.parse(readFileSync(at("design/tokens.json"), "utf8"));
const pick = (path, fallback) => path.split(".").reduce((o, k) => (o && k in o ? o[k] : undefined), tokens) ?? fallback;
const C = { bg: pick("color.light.background", "#fffcf6"), ink: pick("color.light.text", "#181818"), line: pick("color.light.border", "#e3e1db"), accent: pick("color.accent", "#ff2f00"), soft: pick("color.light.accentSoft", "#ffdfd4") };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The builder's step kinds in its own words (kinds measured through workflow/check, tests/unit/flow.test.ts).
const KIND = { apiTriggerNode: "API / Webhook trigger", whatsappNode: "WhatsApp template", callNode: "Voice agent call" };
const detail = (n) =>
  n.type === "whatsappNode" ? n.data.templateName : n.type === "callNode" ? `after ${n.data.delayMinutes} min` : "POST from Nod's ladder";

const W = 260, H = 84, PAD = 60, TOP = 110, GAP_Y = 50, SCALE_X = 1.2;
const nodes = flow.workflow.nodes;
const minX = Math.min(...nodes.map((n) => n.position.x));
const pos = (n) => ({ x: PAD + (n.position.x - minX) * SCALE_X, y: TOP + n.position.y * 0.4 });
const byId = new Map(nodes.map((n) => [n.id, n]));
const width = Math.ceil(Math.max(...nodes.map((n) => pos(n).x)) + W + PAD);
const height = Math.ceil(Math.max(...nodes.map((n) => pos(n).y)) + H + GAP_Y + 70);

// Connections: edges between the same two steps are drawn as one arrow carrying every ending ("delivered · failed").
const pairs = new Map();
for (const e of flow.workflow.edges) {
  const k = `${e.source}>${e.target}`;
  pairs.set(k, [...(pairs.get(k) ?? []), e.sourceHandle].filter(Boolean));
}
const arrows = [...pairs].map(([k, ends]) => {
  const [s, t] = k.split(">").map((id) => pos(byId.get(id)));
  const x1 = s.x + W, y1 = s.y + H / 2, x2 = t.x - 6, y2 = t.y + H / 2, mx = (x1 + x2) / 2;
  const label = ends.length ? `<text x="${mx}" y="${Math.min(y1, y2) - 12}" text-anchor="middle" class="m">${esc(ends.join(" · "))}</text>` : "";
  return `<path d="M${x1} ${y1} C ${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" fill="none" stroke="${C.ink}" stroke-width="1.6" marker-end="url(#a)"/>${label}`;
});

const missing = new Set(evidence.check.issues.map((i) => i.step).filter(Boolean));
const boxes = nodes.map((n) => {
  const { x, y } = pos(n);
  const open = missing.has(n.id);
  return `<g><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="12" fill="${open ? "#ffffff" : C.soft}" stroke="${open ? C.ink : C.accent}" stroke-width="1.5"${open ? ' stroke-dasharray="6 5"' : ""}/>
<text x="${x + 16}" y="${y + 26}" class="k">${esc(KIND[n.type] ?? n.type)}</text>
<text x="${x + 16}" y="${y + 50}" class="h">${esc(n.data.customName ?? n.id)}</text>
<text x="${x + 16}" y="${y + 70}" class="m">${esc(detail(n))}</text></g>`;
});

const c = evidence.check;
const verdict = `Kipps workflow check (${evidence.read_at.slice(0, 10)}): can save ${c.can_save ? "yes" : "no"} · can start ${c.can_start ? "yes" : "no"}`;
const issues = c.issues.map((i) => `${i.severity}: ${i.message}`).join("  ");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="t">
<title id="t">${esc(flow.name)}: the Kipps workflow builder flow Nod's ladder triggers when a manager has not answered</title>
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="${C.ink}"/></marker>
<style>.h{font:600 15px Figtree,system-ui,-apple-system,"Segoe UI",sans-serif;fill:${C.ink}}.k{font:600 11.5px "Geist Mono",ui-monospace,Menlo,monospace;fill:${C.accent}}.s{font:400 13px Figtree,system-ui,sans-serif;fill:#4a4844}.m{font:500 12px "Geist Mono",ui-monospace,Menlo,monospace;fill:#4a4844}</style></defs>
<rect width="${width}" height="${height}" fill="${C.bg}"/>
<text x="${PAD}" y="50" style="font:800 24px Figtree,system-ui,sans-serif;fill:${C.ink}">Kipps flow · ${esc(flow.name)}</text>
<text x="${PAD}" y="78" class="s">Drawn from the graph saved in the Kipps workflow builder (kipps/flows/${esc(flow.name)}.json). A dashed step still needs a setting.</text>
${arrows.join("\n")}
${boxes.join("\n")}
<text x="${PAD}" y="${height - 58}" class="h">${esc(verdict)}</text>
<text x="${PAD}" y="${height - 34}" class="m">${esc(issues || "no issues")}</text>
</svg>
`;
writeFileSync(at("docs/img/kipps-flow.svg"), svg);
console.log(`wrote docs/img/kipps-flow.svg (${nodes.length} steps, ${pairs.size} arrows)`);
