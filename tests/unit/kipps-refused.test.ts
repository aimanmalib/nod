import { describe, expect, test } from "vitest";
import { refusal } from "@/src/kipps/auth";
import { bodyKeys, refusedLine, shortAgent } from "@/src/kipps/refused-log";

// D79: a refused function call leaves one log line that names the part of the check that failed, so a live run can tell an old
// URL from a missing or wrong X-Nod-Key header. The secret and key values below are test values; none may appear in a line.

const SECRET = "path-secret-for-tests-only-0123456789abcdef";
const KEY = "header-key-for-tests-only-0123456789abcdef";
const env = { NOD_FN_SECRET: SECRET, NOD_FN_KEY: KEY } as unknown as NodeJS.ProcessEnv;
const digits = ["+91", "90000", "00042"].join(" ");

describe("refusal names the failed part", () => {
  test("wrong path secret, missing key, wrong key, and a passing call", () => {
    expect(refusal("old-secret", KEY, env)).toBe("path_secret");
    expect(refusal(SECRET, null, env)).toBe("x_nod_key_missing");
    expect(refusal(SECRET, "not-the-key", env)).toBe("x_nod_key_wrong");
    expect(refusal(SECRET, KEY, env)).toBeNull();
  });

  test("no key configured: the header is optional and may repeat the path secret", () => {
    const pathOnly = { NOD_FN_SECRET: SECRET } as unknown as NodeJS.ProcessEnv;
    expect(refusal(SECRET, null, pathOnly)).toBeNull();
    expect(refusal(SECRET, SECRET, pathOnly)).toBeNull();
    expect(refusal(SECRET, "other", pathOnly)).toBe("x_nod_key_wrong");
    expect(refusal(SECRET, null, {} as NodeJS.ProcessEnv)).toBe("no_secret_set");
  });
});

describe("the log line", () => {
  test("carries the reason, function, short agent and key names, never a secret, a value or a number", () => {
    const ua = `Kipps-Agent/2 (${SECRET}) caller ${digits} ${"x".repeat(80)}`;
    const body = { phone: digits, booking_code: "NOD-1234", secret: KEY, "bad key!": 1 };
    const line = refusedLine("answer_lookup", "x_nod_key_wrong", ua, body, env);
    expect(line).toMatch(/^nod: function call refused \(x_nod_key_wrong\): answer_lookup ua=Kipps-Agent\/2 \(•\) caller /);
    expect(line).toContain("keys=phone,booking_code,secret");
    for (const bad of [SECRET, KEY, digits, "NOD-1234", "bad key"]) expect(line).not.toContain(bad);
    expect(shortAgent(ua, env).length).toBeLessThanOrEqual(60);
  });

  test("odd inputs: no agent, a body that is not an object, a function name that is not a name", () => {
    expect(shortAgent(null, env)).toBe("-");
    expect(bodyKeys(null)).toBe("-");
    expect(bodyKeys([1, 2])).toBe("-");
    expect(refusedLine("../etc", "path_secret", null, "text", env)).toBe("nod: function call refused (path_secret): ? ua=- keys=-");
  });
});
