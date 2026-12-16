import { describe, expect, test } from "vitest";
import { settings } from "@/src/config/load";
import { canMove, isDecidable, STATES, type State } from "@/src/escalation/machine";
import { Sla } from "@/src/escalation/sla";
import { desk, okCard, req } from "./escalation-fixture";

// The state machine and its store: only the moves PRD §5.5 allows, every move logged, and a card with an empty field never sent.

describe("machine", () => {
  test("closed is final and nothing skips the card", () => {
    for (const s of STATES) expect(canMove("closed", s as State)).toBe(false);
    expect(canMove("draft", "decided")).toBe(false);
    expect(canMove("incomplete", "sent")).toBe(false);
    expect(canMove("decided", "sent")).toBe(false);
  });

  test("an expired request can be decided only when its outcome keeps it open", () => {
    expect(canMove("expired", "decided", "stay_open_until_office_hours")).toBe(true);
    expect(canMove("expired", "decided", "decline_with_luggage_hold")).toBe(false);
    expect(isDecidable("voice")).toBe(true);
    expect(isDecidable("decided")).toBe(false);
  });
});

describe("store", () => {
  test("a request walks draft → sent → decided → executed → closed, one event per move", () => {
    const { store, log } = desk();
    const e = store.open(req());
    expect(e.state).toBe("draft");
    expect(e.id).toMatch(/^esc_[a-p]{16}$/);
    const sent = new Sla(store, settings.nod, settings.escalation).send(e.id, okCard);
    expect(sent.state).toBe("sent");
    expect(sent.next_due_at).not.toBeNull();
    const d = store.decide(e.id, { outcome: "approved", by: "mgr_primary", choice: "upgrade_free" });
    expect(d).toMatchObject({ state: "decided", outcome: "approved", decided_by: "mgr_primary", next_due_at: null });
    store.move(e.id, "executed");
    store.move(e.id, "closed");
    const kinds = log.list({ booking: "NOD-0001" }).map((x) => x.kind);
    expect(kinds).toEqual(["escalation.draft", "escalation.sent", "escalation.decided", "escalation.executed", "escalation.closed"]);
  });

  test("a move the machine forbids throws and changes nothing", () => {
    const { store, log } = desk();
    const e = store.open(req());
    const before = log.count();
    expect(() => store.move(e.id, "decided")).toThrow(/cannot move from draft to decided/);
    expect(() => store.decide(e.id, { outcome: "approved", by: "m" })).toThrow(/cannot be decided/);
    expect(store.get(e.id)!.state).toBe("draft");
    expect(log.count()).toBe(before);
  });

  test("open requests are listed for the duplicate gate until they are executed or closed", () => {
    const { store } = desk();
    const e = store.open(req());
    expect(store.openList()).toEqual([{ id: e.id, type: "room_move", key: "room_move:nod-0001" }]);
    store.move(e.id, "sent");
    store.decide(e.id, { outcome: "declined", by: "m", choice: "policy" });
    store.move(e.id, "closed");
    expect(store.openList()).toEqual([]);
  });
});

describe("completeness (H3)", () => {
  test("a card with an empty field is not sent: the request waits at incomplete with what is missing", () => {
    const { store, sla, log } = desk();
    const e = store.open(req());
    const out = sla.send(e.id, { ok: false, missing: ["room", "tried"] });
    expect(out).toMatchObject({ state: "incomplete", missing: ["room", "tried"], sent_at: null, next_due_at: null });
    expect(log.list().some((x) => x.kind === "escalation.sent")).toBe(false);
    const later = sla.send(e.id, okCard);
    expect(later).toMatchObject({ state: "sent", missing: [] });
  });
});
