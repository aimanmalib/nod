"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { decideByLink, type Choice } from "@/src/escalation/decide";
import { nodContext } from "@/src/kipps/desk";

// The one write the decision page makes. The form posts the token it was opened with; src/escalation/decide.ts checks it
// again, uses it up and carries the answer out. On success the page reloads read-only; the guest's update goes out after.

export type DecideState = { error: string | null };

const field = (form: FormData, name: string) => String(form.get(name) ?? "");

function choiceFrom(form: FormData): Choice | null {
  switch (field(form, "outcome")) {
    case "approved":
      return { outcome: "approved" };
    case "changed":
      return { outcome: "changed", offer: field(form, "offer") };
    case "declined":
      return { outcome: "declined", reason: field(form, "reason") };
    case "taken_over":
      return { outcome: "taken_over" };
    case "answered":
      return { outcome: "answered", answer_en: field(form, "answer_en").slice(0, 2000), save: form.get("save") === "on" };
    default:
      return null;
  }
}

export async function decide(_prev: DecideState, form: FormData): Promise<DecideState> {
  const token = field(form, "token");
  const choice = choiceFrom(form);
  if (!choice) return { error: "bad_choice" };
  let r;
  try {
    r = decideByLink(nodContext(), token, choice);
  } catch (e) {
    console.error("nod: decision failed:", e instanceof Error ? e.message : e);
    return { error: "unavailable" };
  }
  if (!r.ok) return { error: r.error };
  after(r.later);
  redirect(`/d/${encodeURIComponent(token)}`);
}
