import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { buildExport, checkExport, writeExport } from "@/src/events/export";
import { maskPhones } from "@/src/events/mask";
import { newId } from "@/src/ids";
import { NOW, world } from "./pms-fixture";

// The random source can be pinned, to prove what happens with an unlucky draw that is nearly all digits.
const draw = vi.hoisted(() => ({ uuid: null as string | null }));
vi.mock("node:crypto", async (original) => {
  const real = await original<typeof import("node:crypto")>();
  return { ...real, randomUUID: () => draw.uuid ?? real.randomUUID() };
});

// A made-up number in the shape of an Indian mobile, used only to prove masking.
const FAKE = ["+91", "90000", "00042"].join(" ");

describe("phone masking", () => {
  test("numbers of 10 or more digits keep only their last two", () => {
    expect(maskPhones(`call ${FAKE} now`)).toBe("call +•• ••••• •••42 now");
    expect(maskPhones(FAKE.replace(/\s/g, ""))).toBe("+•• ••••• •••42");
  });

  test("dates, times, booking codes and amounts are left alone", () => {
    const s = "2026-12-16T06:00:00.000Z NOD-1001 room 204 ₹2,500 at 15:00";
    expect(maskPhones(s)).toBe(s);
  });

  test("a calendar date next to other digits is not read as a phone number, and a number beside it is still masked", () => {
    for (const s of ["2026-12-16 12:00", "2026-12-16 2026-12-17", "room 204 2026-12-16"]) expect(maskPhones(s)).toBe(s);
    expect(maskPhones(`2026-12-16 ${FAKE}`)).toBe("2026-12-16 +•• ••••• •••42");
  });
});

describe("event log", () => {
  test("appends in order, masks phone numbers and filters by booking and id", () => {
    const { log } = world();
    const first = log.count();
    const e = log.append({ kind: "pms.note_added", booking_code: "NOD-0001", data: { note: `guest phone ${FAKE}` } });
    expect(e.data.note).toBe("guest phone +•• ••••• •••42");
    expect(log.list({ afterId: e.id - 1 })).toEqual([e]);
    expect(log.list({ booking: "NOD-0001" })).toEqual([e]);
    expect(log.count()).toBe(first + 1);
    expect(e.at).toBe(NOW.toISOString());
  });

  test("a phone number in the reference or booking code is masked too", () => {
    const { log } = world();
    const e = log.append({ kind: "pms.note_added", booking_code: FAKE, ref: `chat ${FAKE}` });
    expect(e).toMatchObject({ booking_code: "+•• ••••• •••42", ref: "chat +•• ••••• •••42" });
    expect(log.list({ afterId: e.id - 1 })).toEqual([e]);
  });

  test("kinds must read area.what_happened", () => {
    const { log } = world();
    for (const kind of ["moved", "PMS.moved", "pms.", "pms moved"]) expect(() => log.append({ kind }), kind).toThrow();
  });
});

describe("event export for evidence/", () => {
  test("a run exports as a valid, fictional file with per-kind counts", () => {
    const { pms, pay, log } = world();
    pms.moveRoom("NOD-0001", "104", "ac");
    pay.charge("NOD-0001", 900, "pickup");
    const doc = buildExport(log, "udaipur", NOW);
    expect(checkExport(doc)).toEqual([]);
    expect(doc).toMatchObject({ format: "nod-events/1", fictional: true, count: 3 });
    expect(doc.kinds).toEqual({ "pms.seeded": 1, "pms.room_moved": 1, "payment.link_sent": 1 });

    const dir = mkdtempSync(join(tmpdir(), "nod-ev-"));
    try {
      const path = writeExport(doc, "unit-run", dir);
      expect(path).toBe(join(dir, "events-unit-run.json"));
      expect(checkExport(JSON.parse(readFileSync(path, "utf8")))).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("a run with payments exports whatever the random ids are, even when the draw is all digits", () => {
    for (const uuid of ["2f26c599-5190-4520-8000-000000000000", "01234567-8901-4345-8789-012345678901"]) {
      draw.uuid = uuid;
      try {
        const { pay, log } = world();
        const { payment } = pay.charge("NOD-0001", 900, "pickup");
        pay.confirm(payment.id);
        expect(payment.id).toMatch(/^pay_[a-z]{16}$/);
        expect(log.list().at(-1)?.ref).toBe(payment.id);
        expect(checkExport(buildExport(log, "udaipur", NOW)), uuid).toEqual([]);
      } finally {
        draw.uuid = null;
      }
    }
  });

  test("generated ids are letters only and differ", () => {
    const ids = Array.from({ length: 2000 }, () => newId("pay"));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !/^pay_[a-z]{16}$/.test(id))).toEqual([]);
  });

  test("an export that lies about its count, holds a phone number or is not fictional is never written", () => {
    const { log } = world();
    const doc = buildExport(log, "udaipur", NOW);
    expect(checkExport({ ...doc, count: doc.count + 1 }).join()).toMatch(/count/);
    expect(checkExport({ ...doc, fictional: false }).join()).toMatch(/fictional/);
    const leaky = { ...doc, events: doc.events.map((e) => ({ ...e, data: { ...e.data, to: FAKE } })) };
    expect(checkExport(leaky)).toContain("contains a phone number");
    expect(() => writeExport(leaky, "leaky", mkdtempSync(join(tmpdir(), "nod-ev-")))).toThrow(/not written/);
    expect(() => writeExport(doc, "../escape")).toThrow(/lower case/);
  });
});
