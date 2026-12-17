import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { BudgetGuard } from "@/src/kipps/budget";
import { KippsClient, kippsEnv } from "@/src/kipps/client";
import { findContact, rows, upsertContact } from "@/src/kipps/contacts-api";
import { assigneeFor } from "@/src/kipps/contacts-stage";
import type { Ctx } from "@/src/kipps/desk";

// JG6b: the contact's `stage` (single_select, D32) against the real Kipps org, through the same upsertContact and
// assigneeFor the server uses. Run on purpose only:  set -a; . state/kipps.env; set +a; npm run kipps:contacts-live
// The same FICTIONAL test number as J6 (never messaged) is moved waiting_manager → decided and read back after each
// write, so the evidence holds two readings with different stages. Member names are not written, only how many and the
// id type. Output: evidence/contacts/live-<YYYYMMDD>-stage.json, number masked. Nothing is deleted or messaged.

const live = Boolean(process.env.KIPPS_API_KEY);
const use = "measurements";
const phone = ["+91", "99999", "0", "4242"].join("");
const mask = (p: string) => p.replace(/\d(?=\d{2})/g, "•");

function ctx(): Ctx {
  const guard = new BudgetGuard(settings.budget, () => undefined);
  const nod = { ...settings.nod, kipps: { ...settings.nod.kipps, contacts: { ...settings.nod.kipps.contacts, enabled: true } } };
  return { nod, client: new KippsClient(settings.nod.kipps, kippsEnv(), guard), guard } as unknown as Ctx;
}

describe.skipIf(!live)("Kipps Contacts stage, live (JG6b)", () => {
  test("the stage field exists and the fictional contact is read with two different stages", { timeout: 120_000 }, async () => {
    const c = ctx();
    const cfg = c.nod.kipps.contacts;
    const stageName = cfg.fields.stage.name;
    const field = async () => {
      const r = await c.client.request("GET", cfg.paths.fields, use);
      return r.ok ? rows(r.data).find((f) => f.name === stageName) ?? null : null;
    };
    const read = async () => {
      const r = await c.client.request("GET", `${cfg.paths.contacts}?${cfg.phone_query}=${encodeURIComponent(phone)}`, use);
      const hit = r.ok ? findContact(cfg, r.data, phone) : null;
      if (!hit) return { found: false };
      const fields = (hit[cfg.body.fields] ?? {}) as Record<string, unknown>;
      return {
        phone_number: mask(String(hit[cfg.body.phone])),
        stage: fields[stageName] ?? null,
        request_status: fields.request_status ?? null,
        assignee_set: hit[cfg.body.assignee] !== undefined && hit[cfg.body.assignee] !== null,
        assignee_type: typeof hit[cfg.body.assignee],
        updated_at: hit.updated_at ?? null,
      };
    };
    const before = await field();
    const list = await c.client.request("GET", cfg.paths.assignees, use);
    const members = list.ok ? rows(list.data) : [];
    const who = await assigneeFor(c, use);
    const top = who.ok ? { [cfg.body.assignee]: who.id } : {};
    let first = await upsertContact(c, phone, { stage: "waiting_manager", request_status: "waiting" }, [], use, top);
    const withAssignee = first;
    // An assignee the API refuses must not cost the stage: measure the same write without it.
    if (!first.ok && who.ok) first = await upsertContact(c, phone, { stage: "waiting_manager", request_status: "waiting" }, [], use);
    const reading1 = await read();
    const second = await upsertContact(c, phone, { stage: "decided", request_status: "approved" }, [], use);
    const reading2 = await read();
    const after = await field();
    const evidence = {
      measured_at: new Date().toISOString(),
      what: "JG6b: the contact stage (single_select) written by src/kipps/contacts-api.ts upsertContact against the real org",
      fictional_contact: "the J6 made-up test number, never messaged; shown masked",
      stage_field: { before: before ? { name: before.name, type: before.type } : null, after: after ? { name: after.name, type: after.type, options: after.options ?? null } : null },
      assignees: { status: list.ok ? 200 : list.status ?? null, members: members.length, id_type: members[0] ? typeof members[0].id : null, picked: who.ok ? "first or configured member" : who.reason },
      writes: [
        { call: "stage waiting_manager + assignee", result: withAssignee },
        ...(withAssignee === first ? [] : [{ call: "stage waiting_manager without assignee", result: first }]),
        { call: "stage decided", result: second },
      ],
      readings: [reading1, reading2],
    };
    const day = evidence.measured_at.slice(0, 10).replaceAll("-", "");
    mkdirSync("evidence/contacts", { recursive: true });
    writeFileSync(`evidence/contacts/live-${day}-stage.json`, JSON.stringify(evidence, null, 2) + "\n");
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(reading1).toMatchObject({ stage: "waiting_manager" });
    expect(reading2).toMatchObject({ stage: "decided" });
  });
});
