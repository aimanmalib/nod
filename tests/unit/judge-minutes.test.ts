import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// The first session on v1.0.15 (22 December): its derived numbers follow its own times, and LIMITS says what it did not reach: the
// rating was not saved, no follow-up came, the photo opened nothing (D143).

const root = new URL("../../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), "utf8");
const file = "evidence/live/20261222-judge-minutes-attempt.json";
type Silence = { from: string; to: string; minutes: number; followup_arrived: boolean };
const d = JSON.parse(read(file)) as {
  first_minutes: { messages: { text: string; called: string[] }[]; asked_at: string; approved_at: string; seconds_ask_to_approval: number; rating_saved: boolean };
  quiet: { silences: Silence[] };
};
const seconds = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 1000;
const bullet = (start: string) => {
  const b = read("docs/LIMITS.md").split("\n- ").find((x) => x.startsWith(start));
  expect(b, start).toBeDefined();
  return b!.replace(/\s+/g, " ");
};

describe("the first session on v1.0.15", () => {
  test("the seconds to the approval come from its two times, and LIMITS says the rating was lost", () => {
    const f = d.first_minutes;
    expect(Math.round(seconds(f.asked_at, f.approved_at))).toBe(f.seconds_ask_to_approval);
    expect(f.messages.some((m) => m.called.includes("record_csat"))).toBe(f.rating_saved);
    const b = bullet("**A judge's first minutes, 22 December");
    expect(b).toContain(file);
    expect(b).toContain(`${f.seconds_ask_to_approval} seconds after the ask`);
    expect(b).toContain("not saved");
  });

  test("each silence is as long as its times say, and LIMITS quotes all of them with no follow-up", () => {
    const min = d.quiet.silences.map((s) => s.minutes);
    for (const s of d.quiet.silences) {
      expect(Math.floor(seconds(s.from, s.to) / 60)).toBe(s.minutes);
      expect(s.followup_arrived).toBe(false);
    }
    expect(bullet("**A guest who stays quiet is not told.**")).toContain(`${min.slice(0, -1).join(", ")} and ${min.at(-1)} minutes`);
  });
});

// 23 December, after D143: the rating is saved and the photo opened a request; the alert and the follow-up did not arrive (D153).
describe("the first minutes repeated on 23 December", () => {
  const FILE = "evidence/live/20261223-judge-first-minutes.json";
  const again = JSON.parse(read(FILE)) as typeof d & { first_minutes: { guest_told_it_was_approved: boolean; rating: { score: number; kipps_contact_csat: number } } };

  test("its seconds follow its times, the saved rating is the one on the contact, and LIMITS tells the wrong room move too", () => {
    const f = again.first_minutes;
    expect(Math.round(seconds(f.asked_at, f.approved_at))).toBe(f.seconds_ask_to_approval);
    expect(f.messages.some((m) => m.called.includes("record_csat"))).toBe(f.rating_saved);
    expect(f.rating.kipps_contact_csat).toBe(f.rating.score);
    const b = bullet("**The same minutes again, 23 December");
    expect(b).toContain(FILE);
    expect(b).toContain(`${f.seconds_ask_to_approval} seconds after the ask`);
    expect(b).toContain("The room move went wrong");
  });

  test("its silence is as long as its times say, brought nothing, and is in LIMITS", () => {
    const [s] = again.quiet.silences;
    expect(Math.floor(seconds(s.from, s.to) / 60)).toBe(s.minutes);
    expect(s.followup_arrived).toBe(false);
    expect(bullet("**A guest who stays quiet is not told.**")).toContain(`${s.minutes} minutes after an approval`);
  });

  test("the two fixes seen on WhatsApp an hour later are cited where LIMITS tells the faults", () => {
    const file = "evidence/live/20261223-room-move-cards.json";
    const { messages } = JSON.parse(read(file)) as { messages: { called: string[]; result?: string; waiting_guest_listed_first?: boolean }[] };
    expect(messages.find((m) => m.called.includes("request_action"))?.result).toBe("done");
    expect(messages.find((m) => m.called.includes("manager_cards"))?.waiting_guest_listed_first).toBe(true);
    for (const b of ["**«cards» hid the waiting guest once.**", "**The same minutes again, 23 December"]) expect(bullet(b)).toContain(file);
    expect(read("docs/LIMITS.md")).not.toContain("not yet repeated on WhatsApp");
  });

  test("LIMITS says the alert did not arrive for as long as no reading shows one arriving", () => {
    const file = "evidence/live/20261223-alert-no-arrival.json";
    const a = JSON.parse(read(file)) as { alerts: { accepted_at: string; arrived: boolean }[]; campaign: { read_at: string; leads: { workflow_status: string }[] }; after_restart: { campaign_paused_and_resumed_at: string; read_at: string; leads_started: number }; late_run: { read_at: string; leads: { workflow_status: string; last_executed_at: string }[] } };
    expect(a.alerts.some((x) => x.arrived)).toBe(false);
    expect(new Set(a.campaign.leads.map((l) => l.workflow_status))).toEqual(new Set(["not_started"]));
    expect(a.after_restart.leads_started).toBe(0);
    const b = bullet("**Alert to the manager's own WhatsApp: built, did not arrive.**");
    expect(b).toContain(file);
    const waited = Math.floor(seconds(a.alerts.at(-1)!.accepted_at, a.campaign.read_at) / 60);
    expect(Number(b.match(/(\d+) minutes after the second/)![1])).toBeLessThanOrEqual(waited);
    expect(b).toContain(`${Math.floor(seconds(a.after_restart.campaign_paused_and_resumed_at, a.after_restart.read_at) / 60)} minutes later`);
    // The last reading: the workflow ran late and failed, so «did not start» alone would be out of date.
    expect(new Set(a.late_run.leads.map((l) => l.workflow_status))).toEqual(new Set(["failed"]));
    const ran = a.late_run.leads.map((l) => l.last_executed_at.slice(11, 16)).sort();
    const words = b.replace(/\s+/g, " ");
    expect(words).toContain(`Read again at ${a.late_run.read_at.slice(11, 16)} UTC, all three had run, between ${ran[0]} and ${ran.at(-1)} UTC, and failed`);
    expect(read("docs/LIMITS.md")).not.toContain("did not start the workflow");
  });
});
