// kipps/ is what the Kipps dashboard is given (PRD §5.2, §5.4): it must match config/ and the functions the server answers.
//  1. kipps/knowledge + kipps/templates are exactly what `npm run kipps:kb` builds from config/ (same bytes).
//  2. agent.md carries the fourteen numbered rules; functions.json types match config/escalation.json; served functions exist.
//  3. Templates follow the WhatsApp limits the card relies on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build, hotelFacts, withFacts } from "../scripts/kipps-kb.mjs";

const root = join(fileURLToPath(import.meta.url), "..", "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const json = (p) => JSON.parse(read(p));

test("kipps:kb output is committed and up to date", () => {
  const files = build();
  assert.ok(files["kipps/knowledge/udaipur.md"], "udaipur knowledge is built");
  for (const [path, text] of Object.entries(files)) assert.equal(read(path), text, `${path} differs: run npm run kipps:kb`);
  assert.deepEqual(build(), files, "two builds give the same bytes");
  const onDisk = readdirSync(join(root, "kipps/templates")).map((f) => `kipps/templates/${f}`);
  for (const f of onDisk) assert.ok(f in files, `${f} is not built from config (stale file)`);
});

test("knowledge carries the emergency lines and every FAQ answer", () => {
  const p = json("config/property.udaipur.json");
  const kb = read("kipps/knowledge/udaipur.md");
  assert.ok(kb.includes(p.emergency.national_line) && kb.includes(p.emergency.front_desk));
  for (const f of p.faq) assert.ok(kb.includes(f.answer_en), f.topic);
  assert.match(kb, /fictional/);
});

test("U5 / D134: the pasted instructions carry the hotel facts of config, and a changed config makes them out of date", () => {
  // 22 Dec: the live agent answered the wifi and breakfast questions without a call and made up a network, a password and a place
  // (evidence/live/20261222-rerun20-outcomes.json, lr-02 and lr-03).
  const p = json(`config/property.${json("config/nod.json").property}.json`);
  const agent = read("kipps/agent.md");
  const pasted = agent.slice(agent.indexOf("\n---\n") + 5);
  assert.ok(pasted.includes(hotelFacts(p)), "the block stands in the pasted part");
  const block = pasted.match(/<!-- hotel-facts:start -->\n([\s\S]*?)<!-- hotel-facts:end -->/)[1];
  for (const fact of [p.times.checkin, p.times.checkout, p.emergency.front_desk, p.emergency.national_line, ...p.faq.map((f) => f.answer_en)])
    assert.ok(block.includes(fact), fact);
  for (const topic of ["wifi", "breakfast", "parking"]) assert.ok(p.faq.some((f) => f.topic === topic), topic);
  assert.equal(withFacts(agent, p), agent, "up to date");
  const late = structuredClone(p);
  late.times.checkout = "10:15";
  assert.notEqual(withFacts(agent, late), agent, "one changed time is noticed");
  const moved = structuredClone(p);
  moved.faq[0].answer_en = "Costs $& and $1.";
  assert.ok(withFacts(agent, moved).includes("Costs $& and $1."), "config text is copied as it is");
  assert.throws(() => withFacts("no markers", p), /markers/);
});

test("U5 / D134: rule 4 keeps answer_lookup first and forbids made-up facts; rule 6 gives the emergency lines of the block", () => {
  const agent = read("kipps/agent.md");
  const rule = (n) => agent.match(new RegExp(`^${n}\\. .*$`, "m"))[0];
  assert.match(rule(4), /^4\. For questions call `answer_lookup` first\./);
  assert.match(rule(4), /only from its result or from «Hotel facts» below/);
  assert.match(rule(4), /never make up a network name, a password/);
  assert.match(rule(2), /also «Hotel facts» below/);
  assert.match(rule(6), /emergency lines from «Hotel facts» below/);
});

test("U4 / D134: a photo becomes a request, with nothing guessed from it", () => {
  const agent = read("kipps/agent.md");
  const photo = agent.slice(agent.indexOf("\n---\n") + 5).match(/^Photos: .*$/m)[0];
  assert.match(photo, /call `request_action` with what the photo shows in `ask_en`/);
  assert.match(photo, /Never guess a cause, a price or a repair time from a photo/);
  assert.match(photo, /fire, smoke or an injury, rule 6 comes first/);
  // 22 Dec: a photo reached request_action with a type the server does not know (evidence/live/20261222-judge-minutes-attempt.json).
  assert.match(photo, /Always fill `type`/);
  const type = json("config/escalation.json").types[photo.match(/a fault in the photo, `(\w+)`/)[1]];
  assert.equal(type.auto, null, "a photo without words goes to a person; nothing changes by itself");
  for (const f of type.required.filter((r) => r !== "booking_code")) assert.ok(photo.includes(`\`${f}\` =`), f);
  assert.match(photo, /cannot tell what the photo shows, call nothing/);
});

test("D143: a bare number from 1 to 5 calls record_csat before any thanks", () => {
  // 22 Dec: «5» under the rating line was thanked with no call, so the rating was lost.
  const pasted = read("kipps/agent.md").split("\n---\n")[1];
  const r14 = pasted.match(/^14\. .*$/m)[0];
  assert.match(r14, /your first and only action is to call `record_csat` with `score` and `phone`, before any thanks/);
  assert.match(r14, /never thank a guest for a rating before it returns/);
  assert.match(r14, /unless your own last message asked for another number/);
  assert.match(pasted.match(/^Before all the rules.*$/m)[0], /a bare number is neither \(rule 14\)/);
});

test("D140: the pasted instructions hold no example decision code an agent could send or repeat", () => {
  const pasted = read("kipps/agent.md").split("\n---\n")[1];
  assert.doesNotMatch(pasted, /\b(approve|change|decline)\s+\d/i);
  const digits = { 4: "four" }[json("config/nod.json").decide_reply.code_digits] ?? String(json("config/nod.json").decide_reply.code_digits);
  assert.ok(pasted.match(/^13\. .*$/m)[0].includes(`followed by a ${digits}-digit code (any case)`), "rule 13 states the length the server uses");
});

test("D140: the follow-up asks guest_context first and claims no decision without a function result", () => {
  const file = read("kipps/follow-up.md");
  const text = file.slice(file.indexOf("\n---\n") + 5).trim();
  assert.match(text, /^First call guest_context /);
  assert.match(text, /Never say a request was approved, declined or done unless a function result says so/);
  assert.ok(json("kipps/functions.json").functions.some((f) => f.name === "guest_context" && f.gate === null));
  assert.match(read("kipps/APPLY.md"), /kipps\/follow-up\.md/);
});

test("agent.md has rules 1 to 14, each naming the functions it needs", () => {
  const agent = read("kipps/agent.md");
  const rules = [...agent.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));
  assert.deepEqual(rules, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
  for (const name of ["lookup_booking", "answer_lookup", "request_action", "judge_mode", "manager_cards", "decide_request", "guest_context", "Assign to Human Agent", "auto_done", "eta_min", "message_hint"])
    assert.ok(agent.includes(name), name);
  assert.match(agent, /End Conversation After Inactivity = 1440/);
});

test("W1 / D54: the pasted instructions open with the {{phone_number}} line and every phone parameter points to it; Malay is answered in Malay", () => {
  const agent = read("kipps/agent.md");
  const pasted = agent.slice(agent.indexOf("\n---\n") + 5).trim();
  assert.equal(pasted.split("\n")[0], "The guest's WhatsApp number is {{phone_number}}. Pass it as `phone` in every function call. Never ask the guest for their number.");
  // manager_inbox stays served but the agent is no longer pointed at it (D77): manager_cards takes its place in the instructions.
  const withPhone = json("kipps/functions.json").functions.filter((f) => f.name !== "manager_inbox" && f.parameters.some((p) => p.name === "phone"));
  const howTo = pasted.split("\n").filter((l) => l.startsWith("- `phone`") || l.startsWith("  ")).join(" ");
  assert.match(howTo, /`phone`: \{\{phone_number\}\}/);
  for (const f of withPhone) {
    assert.ok(howTo.includes(`\`${f.name}\``), `${f.name} is named where phone is explained`);
    assert.match(f.parameters.find((p) => p.name === "phone").description, /\{\{phone_number\}\}/, f.name);
  }
  const rule1 = pasted.match(/^1\. .*$/m)[0];
  assert.match(rule1, /Malay if the guest writes Malay/);
  assert.match(rule1, /Never ask a guest to write in another language/);
});

test("W3e retry / D74: rule 2 says only this turn's function results count and no web address is made up", () => {
  // 19 Dec: in a long chat the agent copied earlier replies ("I've asked the duty manager", three decision links that do not
  // exist) without calling any function; the server log holds no call for that window (evidence/live/20261219-w3e-attempt.json).
  const agent = read("kipps/agent.md");
  const rule2 = agent.slice(agent.indexOf("\n---\n") + 5).match(/^2\. .*$/m)[0];
  assert.match(rule2, /only a result returned in this turn counts, never an earlier message of the chat/);
  assert.match(rule2, /call the function again/);
  assert.match(rule2, /Never write a web address unless it came, character for character, from a function result in this turn/);
});

test("W3e retry 5 / D77: rule 11 calls manager_cards, a name Kipps has never stored, and manager_inbox is named nowhere", () => {
  // 19 Dec, tries 3 and 4: the agent called manager_inbox, the Kipps inbox marked it failed, and nothing reached the route, even
  // with its URL copied from request_action's (evidence/live/20261219-w3e4-attempt.json). The same answer is served as manager_cards.
  const agent = read("kipps/agent.md");
  assert.ok(!agent.includes("manager_inbox"), "the agent is no longer pointed at manager_inbox");
  const spec = json("kipps/functions.json").functions.find((f) => f.name === "manager_cards");
  assert.ok(spec && spec.gate === null, "manager_cards is an ungated function");
  assert.deepEqual(spec.parameters.map((p) => [p.name, p.required]), [["phone", false]], "phone is optional, like the functions Kipps delivers");
  assert.match(read("src/kipps/functions/index.ts"), /^\s+manager_cards: managerInbox,$/m);
});

test("W3e retry 6 / D78: rule 5 passes on the decision link that request_action's reply ends with in judge mode", () => {
  // 19 Dec, try 5: Kipps delivered no function call at all, and in tries 3 to 5 the second call for the link (manager_inbox,
  // manager_cards) never reached the route (evidence/live/20261219-w3e5-attempt.json). request_action, the function Kipps has
  // delivered, now carries the link in judge mode; rule 5 tells the agent to send it.
  const agent = read("kipps/agent.md");
  const rule5 = agent.slice(agent.indexOf("\n---\n") + 5).match(/^5\. .*$/m)[0];
  assert.match(rule5, /when its `reply` ends with a line carrying a decision link \(judge mode: the guest also plays the duty manager\) send that last line unchanged, link included/);
});

test("X2a / D80, D115: rule 5 never opens a request for a status question and tells a carried decision first", () => {
  // 21 Dec: «What's happening with my request?» called request_action as a new request (evidence/live/20261221-guest-context-try.json).
  const agent = read("kipps/agent.md");
  const rule5 = agent.slice(agent.indexOf("\n---\n") + 5).match(/^5\. .*$/m)[0];
  assert.match(rule5, /A question about how a request went .* is never a new request: do not call `request_action` for it/);
  assert.match(rule5, /«status <code>».* → call `check_status` with that code/);
  assert.match(rule5, /no code in the message → call `guest_context` first/);
  assert.match(rule5, /Whenever a result carries `answered_request`, its `message_hint` starts with the manager's decision: tell it first/);
});

test("F15 / D115: one rule above all others calls a function first, and four descriptions start with when to call", () => {
  // 21 Dec, second decide try: «judge mode» and a late-checkout ask were answered from the chat history with no function call
  // and a false approval (second_try in evidence/live/20261221-decide-try.json).
  const agent = read("kipps/agent.md");
  const pasted = agent.slice(agent.indexOf("\n---\n") + 5);
  const first = pasted.match(/^Before all the rules, on every message: .*$/m);
  assert.ok(first, "the function-first rule is in the pasted text");
  assert.ok(first.index < pasted.search(/^1\. /m), "it stands above rule 1");
  assert.match(first[0], /choose the function that fits this message and call it first/);
  assert.match(first[0], /Earlier answers in this chat are out of date: never answer from them, and never repeat an earlier approval/);
  assert.match(pasted.match(/^9\. .*$/m)[0], /even when this chat has done it before/);
  assert.match(pasted.match(/^12\. .*$/m)[0], /asks how a request went without a code → call `guest_context` again/);
  const about = (n) => json("kipps/functions.json").functions.find((f) => f.name === n).description;
  assert.match(about("guest_context"), /^Call it whenever a guest writes without a booking code\b.*how an earlier request went/);
  assert.match(about("judge_mode"), /^Call it every time a message says judge mode, even if this chat has done it before\b/);
  assert.match(about("request_action"), /^Call it every time a guest asks for something to be done\b.*Not for how an earlier request went/);
  assert.match(about("check_status"), /^Call it every time a message says status with a code\b/);
});

test("W3e retry 2 / D75: rule 11 makes the inbox function the first and only action for «cards»", () => {
  // 19 Dec, second try: lr-06 called request_action for real, but «cards» was answered with a list made from the chat and no
  // manager_inbox call, so no decision link came back (evidence/live/20261219-escalation-w3e2.json, function_calls: one row).
  const agent = read("kipps/agent.md");
  const rule11 = agent.slice(agent.indexOf("\n---\n") + 5).match(/^11\. .*$/m)[0];
  assert.match(rule11, /your first and only action is to call `manager_cards` with `phone`, before any other answer/);
  assert.match(rule11, /even when the chat already shows requests/);
  assert.match(rule11, /Never list requests or write decision links yourself/);
  assert.match(rule11, /On `listed` or `none` send its `reply` unchanged, links included/);
});

test("functions.json matches the server and config/escalation.json", () => {
  const spec = json("kipps/functions.json");
  const served = [...read("src/kipps/functions/index.ts").matchAll(/^\s+(\w+): \w+,$/gm)].map((m) => m[1]);
  const ungated = spec.functions.filter((f) => f.gate === null).map((f) => f.name);
  assert.deepEqual(ungated.sort(), [...served].sort(), "every ungated function is served, and only those");
  const gated = [...read("src/kipps/functions/index.ts").matchAll(/GATED: Record<string, Fn> = \{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/(\w+):/g)].map((x) => x[1]));
  assert.deepEqual(gated, ["voice_decision"], "the gated functions served are the voice decision only");
  for (const g of gated) assert.equal(spec.functions.find((f) => f.name === g)?.gate, "G-v", g);
  assert.equal(spec.functions.length, 13);
  const types = json("config/escalation.json").types;
  const ra = spec.functions.find((f) => f.name === "request_action");
  assert.deepEqual(ra.parameters.find((p) => p.name === "type").enum, Object.keys(types));
  const details = ra.parameters.find((p) => p.name === "details").description;
  for (const [type, t] of Object.entries(types)) for (const f of t.required) if (f !== "booking_code") assert.ok(details.includes(f), `${type}.${f}`);
  assert.ok(!/[0-9a-f]{32}/i.test(read("kipps/functions.json")), "no secret in the file");
});

test("templates: UTILITY, numbered parameters, no variable at either end, card ≤ max_words, buttons ≤ 20 characters", () => {
  const nod = json("config/nod.json");
  for (const f of readdirSync(join(root, "kipps/templates"))) {
    const t = json(`kipps/templates/${f}`);
    assert.equal(t.category, "UTILITY", f);
    const nums = [...new Set(t.body.match(/\{\{(\d+)\}\}/g))].map((v) => Number(v.slice(2, -2)));
    assert.deepEqual(nums, nums.map((_, i) => i + 1), `${f}: parameters run 1..n in order`);
    assert.equal(t.example.length, t.parameter_count, f);
    assert.ok(!/^\{\{|\}\}[.\s]*$/.test(t.body.trim()), `${f}: body starts or ends with a variable`);
    assert.ok(!/\n/.test(t.body) && t.example.every((e) => !/\n/.test(e)), `${f}: no new lines`);
    for (const b of t.buttons ?? []) assert.ok(b.text.length <= 20, b.text);
  }
  for (const name of [nod.card.full_template, nod.card.short.template]) {
    const card = json(`kipps/templates/${name}.json`);
    assert.ok(card.body.split(/\s+/).length <= nod.card.max_words, name);
  }
  assert.equal(json(`kipps/templates/${nod.card.button_template}.json`).buttons.length, nod.card.buttons.length);
});

test("KJ11 / D44: short card ≤ 5 body parameters, link in the body or a URL button (one place); guest notice = request id only; fix check Yes / No; drafts are marked, not submitted", () => {
  const nod = json("config/nod.json");
  const short = json(`kipps/templates/${nod.card.short.template}.json`);
  assert.ok(short.parameter_count <= 5, `short card has ${short.parameter_count} parameters`);
  const inBody = nod.card.short.slots.includes("link");
  assert.equal(inBody, !short.buttons, "the link rides in exactly one place");
  if (!inBody) {
    const [b] = short.buttons;
    assert.equal(b.type, "URL");
    assert.match(b.url, /^https:\/\/[^{}\s]+\{\{1\}\}$/);
    assert.ok(b.example[0].startsWith(b.url.replace("{{1}}", "")), "the button example is the URL with a sample token");
  }
  // Meta refused the eight-slot card («Params Words Ratio Exceeds Limit», 18 Dec): every submitted card has ≥ 8 words per slot.
  for (const name of [nod.card.short.template, nod.card.button_template]) {
    const t = json(`kipps/templates/${name}.json`);
    assert.ok(t.body.replace(/\{\{\d+\}\}/g, "").split(/\s+/).filter(Boolean).length >= 8 * t.parameter_count, `${name}: too few words per slot`);
  }
  assert.equal(json(`kipps/templates/${nod.card.full_template}.json`).submittable, nod.card.full_submittable ? undefined : false);
  for (const lang of [...nod.kipps.template_langs, ...nod.kipps.draft_langs]) {
    const t = json(`kipps/templates/${nod.kipps.guest_template.replace("{lang}", lang)}.json`);
    assert.equal(t.parameter_count, 1, `${t.name}: the notice carries the request id only (D44)`);
  }
  for (const lang of nod.fix_check.template_langs) {
    const t = json(`kipps/templates/${nod.fix_check.template.replace("{lang}", lang)}.json`);
    assert.deepEqual(t.buttons.map((x) => x.type), ["QUICK_REPLY", "QUICK_REPLY"], t.name);
  }
  const drafts = [];
  const submit = [];
  for (const f of readdirSync(join(root, "kipps/templates"))) {
    const t = json(`kipps/templates/${f}`);
    (t.submittable === false ? drafts : submit).push(t);
  }
  // A draft in a submitted language is only the eight-slot card (full_submittable false); other drafts are languages the form lacks.
  for (const t of drafts.filter((d) => d.name !== nod.card.full_template)) assert.ok(!nod.kipps.template_langs.includes(t.language), `${t.name}: a draft in a submitted language`);
  for (const t of submit) assert.ok(nod.kipps.template_langs.includes(t.language), `${t.name}: ${t.language} is not a submitted language`);
  // kipps/APPLY.md step 7 names exactly the templates to submit, and lists the drafts as not submittable.
  const apply = read("kipps/APPLY.md");
  const step7 = apply.slice(apply.indexOf("\n7. "), apply.indexOf("\n8. "));
  const named = new Set([...step7.matchAll(/`(nod_[a-z0-9_]+)`/g)].map((m) => m[1]));
  for (const t of [...submit, ...drafts]) assert.ok(named.has(t.name), `APPLY step 7 does not name ${t.name}`);
  const kept = step7.slice(step7.indexOf("not submittable")).split("\n\n")[0];
  for (const t of drafts) assert.ok(kept.includes(`\`${t.name}\``), `${t.name} is not in the «not submittable» list`);
  for (const t of submit) assert.ok(!kept.includes(`\`${t.name}\``), `${t.name} is listed as not submittable`);
});

test("X1 (2): the contact snapshot keeps stage, status and nod tags, never the number, the name or what the guest typed", async () => {
  const { snapshot } = await import("../scripts/kipps-contact-snapshot.mjs");
  const phone = ["+91", "90000", "00042"].join(" ");
  const list = {
    count: 2,
    results: [
      { id: 7, phone_number: ["+91", "90000", "00043"].join(""), name: "Other", custom_fields: { stage: "new" }, tags: [] },
      {
        id: 9,
        phone_number: phone.replace(/ /g, ""),
        name: "Asha Guest",
        custom_fields: { stage: "decided", request_status: "executed", last_request: "late checkout 2pm", room: "204", booking_code: "" },
        tags: [{ name: "nod:late_checkout:approved" }, "vip"],
        updated_at: "2026-12-19T15:06:49",
      },
    ],
  };
  const out = snapshot(list, phone, "salt");
  assert.equal(out.found, true);
  assert.equal(out.fields.stage, "decided");
  assert.equal(out.fields.request_status, "executed");
  assert.equal(out.fields.last_request, "set");
  assert.equal(out.fields.room, "set");
  assert.equal(out.fields.booking_code, "empty");
  assert.deepEqual(out.nod_tags, ["nod:late_checkout:approved"]);
  const text = JSON.stringify(out);
  for (const leak of ["90000", "Asha", "late checkout", "204", "vip", '"9"']) assert.ok(!text.includes(leak), leak);
  assert.match(out.contact, /^[0-9a-f]{16}$/);
  assert.deepEqual(snapshot({ results: [] }, phone, "salt"), { found: false });
});

test("X2b: the contact snapshot finds the guest again by the salted id hash an earlier reading wrote, without the number", async () => {
  const { snapshot } = await import("../scripts/kipps-contact-snapshot.mjs");
  const before = snapshot({ results: [{ id: 9, phone_number: ["+91", "90000", "00042"].join(""), custom_fields: { stage: "closed" }, tags: [] }] }, ["+91", "90000", "00042"].join(" "), "salt");
  const list = [
    { id: 7, phone_number: ["+91", "90000", "00043"].join(""), custom_fields: { stage: "new" }, tags: [] },
    { id: 9, phone_number: ["+91", "90000", "00042"].join(""), custom_fields: { stage: "decided" }, tags: ["nod:pickup:approved"] },
  ];
  const after = snapshot(list, { hash: before.contact }, "salt");
  assert.equal(after.found, true);
  assert.equal(after.contact, before.contact);
  assert.equal(after.fields.stage, "decided");
  assert.deepEqual(after.nod_tags, ["nod:pickup:approved"]);
  assert.deepEqual(snapshot(list, { hash: before.contact }, "other-salt"), { found: false });
  assert.deepEqual(snapshot([{ phone_number: "x" }], { hash: before.contact }, "salt"), { found: false });
});

test("R11a / D108: rule 12 reads guest_context first for a known number and never asks a guest with a current stay for the code", () => {
  // Judges asked that a guest who writes again from the same number be known without a booking code (round 7, N11). guest_context
  // answers room, guest_lang and stage (config/nod.json kipps.contacts.read); a `returning` result with a `room` is the current stay.
  const pasted = read("kipps/agent.md").slice(read("kipps/agent.md").indexOf("\n---\n") + 5);
  const rule = (n) => pasted.match(new RegExp(`^${n}\\. .*$`, "m"))[0];
  const r12 = rule(12);
  assert.match(r12, /^12\. First message of a chat that carries no booking code → your first action is to call `guest_context` with `phone`, before any answer or question/);
  // The rules whose first action is fixed (safety, a person, judge mode, cards, a manager's decision) still come first.
  assert.match(r12, /unless rule 6, 7, 9, 11, 13 or 14 applies/);
  assert.match(r12, /On `returning` with a `room`, .*never ask for the booking code or last name/);
  assert.match(r12, /answer in its `guest_lang`/);
  assert.match(r12, /call `request_action` with `phone` and no booking code/);
  assert.match(r12, /On `new`, `unknown` or `no_phone`, carry on with rule 3/);
  assert.ok(!/confirms no booking/.test(r12), "the old sentence that sent every guest back to lookup_booking is gone");
  // Rule 3 names the exception, so the two rules never ask the agent for opposite things.
  const r3 = rule(3);
  assert.match(r3, /Before any booking action, get the booking code and last name, then call `lookup_booking`, unless rule 12 found the guest's current stay/);
  // The function the rule reads answers a room, so «returning with a room» can happen.
  const ctxFields = json("config/nod.json").kipps.contacts.read.fields;
  assert.ok(ctxFields.includes("room") && ctxFields.includes("guest_lang"), "guest_context answers room and guest_lang");
  const returns = json("kipps/functions.json").functions.find((f) => f.name === "guest_context").returns;
  for (const f of ["room", "guest_lang"]) assert.ok(returns.includes(f), f);
});
