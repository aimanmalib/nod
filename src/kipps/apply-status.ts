// What the Kipps dashboard holds for Nod, compared with what kipps/ says it should hold (kipps/APPLY.md steps 5–7).
// Pure: the caller reads the live lists (scripts/kipps-status.mjs) and gives them here. Only names, languages, categories and
// review states leave this module; numbers, ids, URLs and tokens in the live answers are never copied.
// No imports, so plain Node (type stripping) can load it from the script as well as vitest.

export type ExpectedTemplate = { name: string; language: string; category: string };
export type LiveTemplate = Record<string, unknown>;
export type BuiltInRule = { label: string; pattern: string };

/** live_language / live_category: what Meta holds (null until submitted); a category Meta changed shows up in `recategorised`. */
export type TemplateRow = { name: string; language: string; category: string; status: string; live_language: string | null; live_category: string | null };
export type ApplyStatus = {
  templates: TemplateRow[];
  templates_submitted: number;
  templates_approved: number;
  templates_unknown: string[];
  /** Templates Meta filed under another category (MARKETING): resubmit as UTILITY under a new name the same day (KJ11). */
  templates_recategorised: string[];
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

function liveCategory(t: LiveTemplate): string | null {
  const c = text(t.category) || text(t.template_category);
  return c ? c.toUpperCase() : null;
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
    if (!hit) return { ...want, status: NOT_SUBMITTED, live_language: null, live_category: null };
    return { ...want, status: liveStatus(hit), live_language: liveLanguage(hit) || null, live_category: liveCategory(hit) };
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
    templates_recategorised: t.rows.filter((r) => r.live_category !== null && r.live_category !== r.category).map((r) => r.name),
    functions_present: f.present,
    functions_missing: f.missing,
    built_in: f.built_in,
    // The live WhatsApp test (APPLY.md step 8) needs every template approved, every function and every built-in in place.
    ready_for_live_test: approved === t.rows.length && f.missing.length === 0 && f.built_in.every((b) => b.present),
  };
}
