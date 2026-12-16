// npm run kipps:apply — the plan for putting kipps/ into the Kipps dashboard, printed from the same files kipps/APPLY.md uses.
// Writing it through the Kipps API waits for spike S0 (can the developer API write an agent's instructions and functions?).
// Until S0 says yes this only prints the plan; it never calls Kipps and never prints the function secret.
// Runs with plain Node (type stripping): node kipps/apply.ts [--json]
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL(".", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, dir), "utf8");

type Param = { name: string; type: string; required: boolean };
type Spec = { name: string; gate: string | null; parameters: Param[] };
type Functions = { url: string; method: string; functions: Spec[] };

export function plan() {
  const agent = read("agent.md");
  const cut = agent.indexOf("\n---\n");
  const fns = JSON.parse(read("functions.json")) as Functions;
  const templates = readdirSync(new URL("templates/", dir))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(read(`templates/${f}`)) as { name: string; language: string; category: string; parameter_count: number });
  return {
    agent: { name: "Nod Desk", type: "WhatsApp AI Agent", end_after_inactivity_min: 1440, instructions_chars: agent.slice(cut + 5).trim().length },
    knowledge: readdirSync(new URL("knowledge/", dir)).filter((f) => f.endsWith(".md")).sort(),
    functions: fns.functions
      .filter((f) => f.gate === null)
      .map((f) => ({ name: f.name, method: fns.method, url: `${fns.url}${f.name}`, parameters: f.parameters.map((p) => `${p.name}${p.required ? "*" : ""}:${p.type}`) })),
    gated: fns.functions.filter((f) => f.gate !== null).map((f) => `${f.name} (${f.gate})`),
    built_in: ["Assign to Human Agent", "Send WhatsApp Notification", "Tag Contact"],
    templates: templates.map((t) => `${t.name} [${t.category}, ${t.language}, ${t.parameter_count} parameters]`),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const p = plan();
  if (process.argv.includes("--json")) console.log(JSON.stringify(p, null, 2));
  else {
    console.log(`Agent ${p.agent.name} (${p.agent.type}), inactivity ${p.agent.end_after_inactivity_min} min, instructions ${p.agent.instructions_chars} characters`);
    console.log(`Knowledge: ${p.knowledge.join(", ")}`);
    for (const f of p.functions) console.log(`Function ${f.name}: ${f.method} ${f.url} (${f.parameters.join(", ")})`);
    console.log(`Not yet (gated): ${p.gated.join(", ")}`);
    console.log(`Built-in: ${p.built_in.join(", ")}`);
    for (const t of p.templates) console.log(`Template ${t}`);
  }
  console.log("Plan only: the Kipps API has not been shown to write agents (spike S0). Apply it by hand with kipps/APPLY.md.");
}
