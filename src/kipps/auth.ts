import { createHash, timingSafeEqual } from "node:crypto";

// Who may call the API functions: Kipps, which knows the secret path segment (NOD_FN_SECRET). Both sides are hashed first so
// the comparison takes the same time whatever the length or the first wrong character. If the agent can send headers, an
// X-Nod-Key header is checked too: required when NOD_FN_KEY is set, and compared with it (or with the path secret) when present.

const MIN = 32;
const digest = (s: string) => createHash("sha256").update(s).digest();

export const sameSecret = (given: string, want: string) => timingSafeEqual(digest(given), digest(want));

export function authorized(pathSecret: string, headerKey: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const want = env.NOD_FN_SECRET;
  if (!want || want.length < MIN) return false;
  const pathOk = sameSecret(pathSecret, want);
  const key = env.NOD_FN_KEY;
  if (key && headerKey === null) return false;
  const headerOk = headerKey === null || sameSecret(headerKey, key || want);
  return pathOk && headerOk;
}

/** The owner's actions from /board (revoke a learned answer): `Authorization: Bearer <NOD_ADMIN_TOKEN>`. No token set = nobody. */
export function adminAuthorized(header: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const want = env.NOD_ADMIN_TOKEN;
  if (!want || want.length < MIN || !header) return false;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return Boolean(m) && sameSecret(m![1], want);
}
