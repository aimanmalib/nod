// What the Kipps dashboard holds for Nod, compared with what kipps/ says it should hold (kipps/APPLY.md steps 5–7).
// Pure: the caller reads the live lists (scripts/kipps-status.mjs) and gives them here. Only names, languages, categories and
// review states leave this module; numbers, ids, URLs and tokens in the live answers are never copied.
// No imports, so plain Node (type stripping) can load it from the script as well as vitest.

export type ExpectedTemplate = { name: string; language: string; category: string };
export type LiveTemplate = Record<string, unknown>;
export type BuiltInRule = { label: string; pattern: string };

export type TemplateRow = { name: string; language: string; category: string; status: string };
export type ApplyStatus = {
  templates: TemplateRow[];
  templates_submitted: number;
  templates_approved: number;
  templates_unknown: string[];
  functions_present: string[];
  functions_missing: string[];
  built_in: { label: string; present: boolean; names: string[] }[];
  ready_for_live_test: boolean;
};

export const NOT_SUBMITTED = "NOT_SUBMITTED";
const APPROVED = "APPROVED";

const text = (v: unknown) => (typeof v === "string" ? v : "");

// Meta returns `status` (APPROVED, PENDING, REJECTED …); some wrappers call it `template_status` or `review_status`.
function liveStatus(t: LiveTemplate): string {
  const s = text(t.status) || text(t.template_status) || text(t.review_status);
  return s ? s.toUpperCase() : "UNKNOWN";
}

function liveLanguage(t: LiveTemplate): string {
  const l = text(t.language) || text(t.language_code);
  return l.toLowerCase();
}

// A live template matches when its name matches and, if it states a language, the language starts the same way (en / en_US).
function matches(t: LiveTemplate, want: ExpectedTemplate): boolean {
  if (text(t.name) !== want.name) return false;
  const lang = liveLanguage(t);
  return !lang || lang === want.language || lang.startsWith(`${want.language}_`);
}

export function compareTemplates(expected: ExpectedTemplate[], live: LiveTemplate[]) {
  const rows: TemplateRow[] = expected.map((want) => {
    const hit = live.find((t) => matches(t, want));
    return { ...want, status: hit ? liveStatus(hit) : NOT_SUBMITTED };
  });
  const known = new Set(expected.map((t) => t.name));
  const unknown = [...new Set(live.map((t) => text(t.name)).filter((n) => n && !known.has(n)))].sort();
  return { rows, unknown };
}

export function compareFunctions(expected: string[], liveNames: string[], rules: BuiltInRule[]) {
  const have = new Set(liveNames);
  return {
    present: expected.filter((n) => have.has(n)),
    missing: expected.filter((n) => !have.has(n)),
    built_in: rules.map((r) => {
      const re = new RegExp(r.pattern);
      const names = liveNames.filter((n) => re.test(n)).sort();
      return { label: r.label, present: names.length > 0, names };
    }),
  };
}

export function applyStatus(
  expected: { templates: ExpectedTemplate[]; functions: string[]; builtIn: BuiltInRule[] },
  live: { templates: LiveTemplate[]; functionNames: string[] },
): ApplyStatus {
  const t = compareTemplates(expected.templates, live.templates);
  const f = compareFunctions(expected.functions, live.functionNames, expected.builtIn);
  const approved = t.rows.filter((r) => r.status === APPROVED).length;
  return {
    templates: t.rows,
    templates_submitted: t.rows.filter((r) => r.status !== NOT_SUBMITTED).length,
    templates_approved: approved,
    templates_unknown: t.unknown,
    functions_present: f.present,
    functions_missing: f.missing,
    built_in: f.built_in,
    // The live WhatsApp test (APPLY.md step 8) needs every template approved, every function and every built-in in place.
    ready_for_live_test: approved === t.rows.length && f.missing.length === 0 && f.built_in.every((b) => b.present),
  };
}
