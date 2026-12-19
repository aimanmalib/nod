import { createHash, timingSafeEqual } from "node:crypto";

// Who may call the API functions: Kipps, which knows the secret path segment (NOD_FN_SECRET). Both sides are hashed first so
// the comparison takes the same time whatever the length or the first wrong character. If the agent can send headers, an
// X-Nod-Key header is checked too: required when NOD_FN_KEY is set, and compared with it (or with the path secret) when present.

const MIN = 32;
const digest = (s: string) => createHash("sha256").update(s).digest();

export const sameSecret = (given: string, want: string) => timingSafeEqual(digest(given), digest(want));

/** Which part of a function call failed the check; null = authorised. Names only, never a value (D79). */
export type Refusal = "no_secret_set" | "path_secret" | "x_nod_key_missing" | "x_nod_key_wrong";

export function refusal(pathSecret: string, headerKey: string | null, env: NodeJS.ProcessEnv = process.env): Refusal | null {
  const want = env.NOD_FN_SECRET;
  if (!want || want.length < MIN) return "no_secret_set";
  const pathOk = sameSecret(pathSecret, want);
  const key = env.NOD_FN_KEY;
  if (!pathOk) return "path_secret";
  if (key && headerKey === null) return "x_nod_key_missing";
  if (headerKey !== null && !sameSecret(headerKey, key || want)) return "x_nod_key_wrong";
  return null;
}

export const authorized = (pathSecret: string, headerKey: string | null, env: NodeJS.ProcessEnv = process.env): boolean =>
  refusal(pathSecret, headerKey, env) === null;

/** The owner's actions from /board (revoke a learned answer): `Authorization: Bearer <NOD_ADMIN_TOKEN>`. No token set = nobody. */
export function adminAuthorized(header: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const want = env.NOD_ADMIN_TOKEN;
  if (!want || want.length < MIN || !header) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return Boolean(m) && sameSecret(m![1], want);
}
