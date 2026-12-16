import { createHmac, timingSafeEqual } from "node:crypto";
import { tx, type Db } from "@/src/db/open";
import { newId } from "@/src/ids";

// Signed decision links /d/<token> (PRD §5.4, D-N02). token = base64url(claims) "." base64url(HMAC-SHA256(NOD_LINK_SECRET, claims)).
// Claims: escalation id, manager id, expiry, and a one-time nonce. Opening the page only verifies; acting on it consumes the
// nonce, so a link works once. The token itself is never written to the event log: log the escalation id and the nonce.

export type Claims = { e: string; m: string; x: number; n: string };

export type LinkCheck = { ok: true; claims: Claims } | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "used" };

const MIN_SECRET = 32;

/** The signing secret from the environment. A missing or short secret stops the server instead of signing weak links. */
export function linkSecret(value: string | undefined = process.env.NOD_LINK_SECRET): string {
  if (!value || value.length < MIN_SECRET) throw new Error(`NOD_LINK_SECRET must be set and at least ${MIN_SECRET} characters`);
  return value;
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const mac = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest();

export function signLink(
  who: { escalation_id: string; manager_id: string },
  o: { secret: string; ttlMin: number; now: Date },
): { token: string; claims: Claims } {
  const claims: Claims = { e: who.escalation_id, m: who.manager_id, x: o.now.getTime() + o.ttlMin * 60_000, n: newId("lnk") };
  const body = b64(JSON.stringify(claims));
  return { token: `${body}.${b64(mac(o.secret, body))}`, claims };
}

/** Signature, shape and expiry. Does not consume the link. */
export function verifyLink(token: string, o: { secret: string; now: Date }): LinkCheck {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: "malformed" };
  const [body, sig] = parts;
  const given = Buffer.from(sig, "base64url");
  const want = mac(o.secret, body);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return { ok: false, reason: "bad_signature" };
  let claims: Claims;
  try {
    claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  const shaped = ["e", "m", "n"].every((k) => typeof claims[k as keyof Claims] === "string") && Number.isFinite(claims.x);
  if (!shaped) return { ok: false, reason: "malformed" };
  if (o.now.getTime() >= claims.x) return { ok: false, reason: "expired" };
  return { ok: true, claims };
}

/** Verify and use up the link in one transaction. The second use of the same link is refused. */
export function consumeLink(db: Db, token: string, o: { secret: string; now: Date }): LinkCheck {
  const check = verifyLink(token, o);
  if (!check.ok) return check;
  const { e, m, n } = check.claims;
  return tx(db, () => {
    const used = db.prepare("SELECT 1 FROM link_uses WHERE nonce = ?").get(n);
    if (used) return { ok: false, reason: "used" } as const;
    db.prepare("INSERT INTO link_uses (nonce, escalation_id, manager_id, used_at) VALUES (?, ?, ?, ?)").run(n, e, m, o.now.toISOString());
    return check;
  });
}

/** The full link for the card: site origin + config/nod.json links.path + token. */
export const linkUrl = (origin: string, path: string, token: string) => `${origin.replace(/\/$/, "")}${path}${token}`;
