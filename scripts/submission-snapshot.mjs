// Timestamped copy of what goes into the submission form (PRD G5, "salinan bercap masa"):
//   npm run submission:snapshot
// Reads config/submission.json, then records in evidence/submission/<UTC stamp>.json: the commit, each form answer
// exactly as it will be pasted (with its word count against the form limit), the sha256 and size of the video,
// thumbnail and deck, and the public links from kit.config.json. Missing files or empty links are listed under
// `missing` and make `ready` false; nothing is guessed. Exit code is 0 either way: the file is the record.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const words = (text) => (text.match(/\S+/g) ?? []).length;

// The text between two markers, trimmed; null when either marker is missing or out of order.
export function between(text, start, end) {
  const a = text.indexOf(start);
  const b = a < 0 ? -1 : text.indexOf(end, a + start.length);
  return a < 0 || b < 0 ? null : text.slice(a + start.length, b).trim();
}

// An answer may end with a `suffix` sentence that the form tool adds at fill time (X12: the bot number comes from a
// file outside git); it counts toward the word limit and is recorded without the number.
export function answers(formText, spec) {
  return spec.map((s) => {
    const text = between(formText, s.start, s.end);
    const n = text === null ? 0 : words(text) + words(s.suffix ?? "");
    const ok = text !== null && n >= s.min_words && n <= s.max_words;
    const rec = { id: s.id, field: s.field, words: n, min_words: s.min_words, max_words: s.max_words, ok, text };
    return s.suffix ? { ...rec, suffix: s.suffix } : rec;
  });
}

export function links(kit, spec) {
  return Object.fromEntries(spec.map((l) => [l.id, typeof kit[l.key] === "string" && kit[l.key].trim() ? kit[l.key].trim() : null]));
}

export function missing({ answers: ans, files, links: lnk }) {
  return [
    ...ans.filter((a) => !a.ok).map((a) => `answer:${a.id}`),
    ...files.filter((f) => !f.ok).map((f) => `file:${f.id}`),
    ...Object.entries(lnk).filter(([, v]) => v === null).map(([k]) => `link:${k}`),
  ];
}

const sha256 = (path) =>
  new Promise((resolve, reject) => {
    const h = createHash("sha256");
    createReadStream(path).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });

export async function fileRecord(root, f) {
  const p = join(root, f.path);
  if (!existsSync(p)) return { id: f.id, path: f.path, ok: false, sha256: null, bytes: null };
  const rec = { id: f.id, path: f.path, ok: true, sha256: await sha256(p), bytes: statSync(p).size };
  if (f.length_from) {
    const seconds = JSON.parse(readFileSync(join(root, f.length_from), "utf8")).tempoh ?? null;
    rec.seconds = seconds;
    rec.ok = typeof seconds === "number" && seconds <= f.max_seconds;
  }
  return rec;
}

export async function snapshot(root, now = new Date(), commit = null) {
  const cfg = JSON.parse(readFileSync(join(root, "config/submission.json"), "utf8"));
  const kit = JSON.parse(readFileSync(join(root, "kit.config.json"), "utf8"));
  const ans = answers(readFileSync(join(root, cfg.form.file), "utf8"), cfg.form.answers);
  const files = [];
  for (const f of cfg.files) files.push(await fileRecord(root, f));
  const lnk = links(kit, cfg.links);
  const miss = missing({ answers: ans, files, links: lnk });
  return { taken_at: now.toISOString(), commit, form: cfg.form.file, answers: ans, files, links: lnk, missing: miss, ready: miss.length === 0 };
}

export const stamp = (d) => d.toISOString().slice(0, 16).replace(/[-:]/g, "");

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const now = new Date();
  const snap = await snapshot(root, now, commit);
  const outDir = join(root, JSON.parse(readFileSync(join(root, "config/submission.json"), "utf8")).out_dir);
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `${stamp(now)}.json`);
  writeFileSync(out, JSON.stringify(snap, null, 2) + "\n");
  console.log(`${out.slice(root.length + 1)}: ready ${snap.ready}${snap.missing.length ? `, missing ${snap.missing.join(", ")}` : ""}`);
}
