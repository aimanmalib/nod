// Draws n8n/nod-follow-up.json as a canvas picture: docs/img/n8n-follow-up.svg (node names, kinds, positions and
// connections read from the flow file, so the picture cannot drift from the flow). `node scripts/n8n-canvas.mjs`.
// The PNG beside it is a browser screenshot of this SVG. Colours are the site tokens (design/tokens.json).
import { readFileSync, writeFileSync } from "node:fs";

const flow = JSON.parse(readFileSync(new URL("../n8n/nod-follow-up.json", import.meta.url), "utf8"));
const tokens = JSON.parse(readFileSync(new URL("../design/tokens.json", import.meta.url), "utf8"));
const out = new URL("../docs/img/n8n-follow-up.svg", import.meta.url);

const pick = (path, fallback) => path.split(".").reduce((o, k) => (o && k in o ? o[k] : undefined), tokens) ?? fallback;
const C = {
  bg: pick("color.light.background", "#fffcf6"),
  ink: pick("color.light.text", "#181818"),
  line: pick("color.light.border", "#e3e1db"),
  accent: pick("color.accent", "#ff2f00"),
  soft: pick("color.light.accentSoft", "#ffdfd4"),
};
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// What each node kind does, in words (the flow's node types are checked against the published packages in tests).
const KIND = {
  "n8n-nodes-base.scheduleTrigger": "Schedule",
  "n8n-nodes-base.httpRequest": "HTTP Request",
  "n8n-nodes-base.splitOut": "Split Out",
  "n8n-nodes-base.switch": "Switch",
  "n8n-nodes-kipps.kippsAi": "Kipps node",
};

const W = 200, H = 64, PAD = 60, TOP = 110;
const xs = flow.nodes.map((n) => n.position[0]), ys = flow.nodes.map((n) => n.position[1]);
const minX = Math.min(...xs), minY = Math.min(...ys);
const at = (n) => ({ x: PAD + (n.position[0] - minX) * 1.5, y: TOP + (n.position[1] - minY) * 0.62 });
const byName = new Map(flow.nodes.map((n) => [n.name, n]));
const width = Math.ceil(Math.max(...flow.nodes.map((n) => at(n).x)) + W + PAD);
const height = Math.ceil(Math.max(...flow.nodes.map((n) => at(n).y)) + H + PAD);

const edges = [];
const labelsOut = [];
for (const [from, outs] of Object.entries(flow.connections)) {
  const a = at(byName.get(from));
  const src = byName.get(from);
  const labels = src.parameters?.rules?.values?.map((r) => r.outputKey) ?? [];
  outs.main.forEach((targets, i) => {
    for (const t of targets) {
      const b = at(byName.get(t.node));
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x - 6, y2 = b.y + H / 2, mx = (x1 + x2) / 2;
      edges.push(`<path d="M${x1} ${y1} C ${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" fill="none" stroke="${C.ink}" stroke-width="1.6" marker-end="url(#a)"/>`);
      if (labels[i]) labelsOut.push(`<text x="${x2 - 10}" y="${y2 - 7}" text-anchor="end" class="m" paint-order="stroke" stroke="${C.bg}" stroke-width="5" stroke-linejoin="round">${esc(labels[i])}</text>`);
    }
  });
}

const nodes = flow.nodes.map((n) => {
  const { x, y } = at(n);
  const kipps = n.type.startsWith("n8n-nodes-kipps") || /kipps/i.test(JSON.stringify(n.parameters?.url ?? ""));
  const fill = kipps ? C.soft : "#ffffff", stroke = kipps ? C.accent : C.line;
  return `<g><rect x="${x}" y="${y}" width="${W}" height="${H}" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>
<text x="${x + 16}" y="${y + 27}" class="h">${esc(n.name)}</text>
<text x="${x + 16}" y="${y + 48}" class="s">${esc(KIND[n.type] ?? n.type)}${kipps && !n.type.startsWith("n8n-nodes-kipps") ? " · Kipps API" : ""}</text></g>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-labelledby="t">
<title id="t">${esc(flow.name ?? "n8n flow")}: the follow-up ladder as an n8n flow</title>
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10z" fill="${C.ink}"/></marker>
<style>.h{font:600 14px Figtree,system-ui,-apple-system,"Segoe UI",sans-serif;fill:${C.ink}}.s{font:400 12.5px Figtree,system-ui,sans-serif;fill:#4a4844}.m{font:500 11.5px "Geist Mono",ui-monospace,Menlo,monospace;fill:#4a4844}</style></defs>
<rect width="${width}" height="${height}" fill="${C.bg}"/>
<text x="${PAD}" y="48" style="font:800 24px Figtree,system-ui,sans-serif;fill:${C.ink}">n8n/nod-follow-up.json</text>
<text x="${PAD}" y="74" class="s">Every minute: read the ladder steps that are due from Nod, send each through Kipps, report back. Kipps calls are tinted.</text>
${edges.join("\n")}
${labelsOut.join("\n")}
${nodes.join("\n")}
</svg>
`;
writeFileSync(out, svg);
console.log(`wrote ${out.pathname.split("/").slice(-3).join("/")} (${flow.nodes.length} nodes)`);
