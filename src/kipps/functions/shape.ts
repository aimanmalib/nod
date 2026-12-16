import type { Ctx } from "../desk";

// What every API function takes and returns. Kipps posts the parameters the agent filled as JSON (PRD §5.2); the answer is JSON
// the agent reads. `reply` is the sentence for the guest, from config/lang (D-N10). `later` runs after the answer is sent
// (Next.js after()), so a slow Kipps call never delays the agent's reply past its 5 s limit.

export type Input = Record<string, unknown>;

export type FnResult = { status: number; body: Record<string, unknown>; later?: () => Promise<void> };

export type Fn = (ctx: Ctx, input: Input) => FnResult | Promise<FnResult>;

export const ok = (body: Record<string, unknown>, later?: FnResult["later"]): FnResult => ({ status: 200, body: { ok: true, ...body }, later });

export const bad = (error: string, detail: string): FnResult => ({ status: 400, body: { ok: false, error, detail } });

/** A parameter as text: strings trimmed, numbers kept, anything else empty. */
export const text = (v: unknown) => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "");

/** Fields the agent may pass that are not request fields. */
export const META = new Set(["type", "lang", "guest_lang", "guest_text", "ask_en", "tried", "phone", "details", "sentiment"]);
