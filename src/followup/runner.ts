import { WEB_CALL } from "@/src/config/voice-schema";
import type { SlaEffect } from "@/src/escalation/sla";
import type { CallResult, Template } from "@/src/kipps/client";
import type { Ctx } from "@/src/kipps/desk";
import { deskEffect } from "@/src/kipps/effect";
import { digits } from "@/src/kipps/managers";
import type { Item, Recipient } from "./outbox";

// Who sends a fired ladder step (D-N16, config/nod.json sla.runner):
//   "server" → src/kipps/effect.ts sends it to Kipps from this process (the default).
//   "n8n"    → the same effect runs with a client that writes each message to the outbox instead of calling Kipps. What is
//              sent, to whom and with which template is therefore decided by one piece of code for both runners.
// Only the ladder is handed over: the first card after request_action and the contact update are still sent by the server.

/** Which manager or guest a number belongs to, so the outbox can store an id instead of the number (D-N11). */
function recipientOf(ctx: Ctx, to: string, escalationId: string): Recipient | null {
  const m = ctx.managers.list.find((x) => digits(x.phone) === digits(to));
  if (m) return { kind: "manager", id: m.id };
  const guest = ctx.phones.get(escalationId);
  return guest && digits(guest) === digits(to) ? { kind: "guest", id: escalationId } : null;
}

/** A Kipps client whose sendTemplate queues the message for n8n; every other call goes to the real client. */
function queuingClient(ctx: Ctx, escalationId: string, action: string): Ctx["client"] {
  const sendTemplate = async (t: Template): Promise<CallResult> => {
    const recipient = recipientOf(ctx, t.to, escalationId);
    if (!recipient) return { ok: false, reason: "rejected", attempts: 0 };
    const item = ctx.outbox.queue({ escalation_id: escalationId, action, kind: "template", recipient, template_name: t.template_name, params: t.parameters.body });
    return { ok: true, status: 202, attempts: 0, auth: "n8n", data: { queued: item.id } };
  };
  return Object.create(ctx.client, { sendTemplate: { value: sendTemplate } });
}

export function ladderEffect(ctx: Ctx): SlaEffect {
  const server = deskEffect(ctx);
  return async (esc, step) => {
    if (ctx.nod.sla.runner !== "n8n") return server(esc, step);
    // The voice step places a call only when voice is on (G-v); with the n8n runner the call is n8n's (Call duty manager node).
    // On route "web_call" nobody is called, so nothing is queued for n8n either; the server only records the wait.
    if (step.action === "voice_call") {
      if (ctx.nod.kipps.voice.route === WEB_CALL) return server(esc, step);
      const m = ctx.managers.primary;
      if (ctx.nod.sla.voice_enabled && m) ctx.outbox.queue({ escalation_id: esc.id, action: step.action, kind: "call", recipient: { kind: "manager", id: m.id } });
      return;
    }
    return deskEffect({ ...ctx, client: queuingClient(ctx, esc.id, step.action) })(esc, step);
  };
}

export type DueStep = {
  id: string;
  escalation_id: string;
  action: string;
  kind: Item["kind"];
  to: string;
  template_name: string | null;
  parameters: { body: string[] };
  created_at: string;
};

/**
 * The steps n8n should send now, with each number looked up at read time. A guest number lives only in memory (D-N11): after
 * a restart it is gone, and the step is closed as failed instead of being handed out without a recipient.
 */
export function dueSteps(ctx: Ctx): DueStep[] {
  const out: DueStep[] = [];
  for (const item of ctx.outbox.open(ctx.nod.followup.due_limit)) {
    const r = item.recipient;
    const to = r.kind === "manager" ? ctx.managers.list.find((m) => m.id === r.id)?.phone : ctx.phones.get(r.id);
    if (!to) {
      ctx.outbox.ack(item.id, false, "recipient_gone");
      continue;
    }
    out.push({
      id: item.id,
      escalation_id: item.escalation_id,
      action: item.action,
      kind: item.kind,
      to,
      template_name: item.template_name,
      parameters: { body: item.params },
      created_at: item.created_at,
    });
  }
  return out;
}
