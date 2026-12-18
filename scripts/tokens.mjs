// Generates app/tokens.css (and the favicon app/icon.svg) from design/tokens.json (measured taste values) + kit.config.json (this entry's identity).
//   node scripts/tokens.mjs           write app/tokens.css
//   node scripts/tokens.mjs --check   exit 1 when app/tokens.css is stale (runs before every build)
// Code reads tokens; code does not store values. kit.config.json "theme" is the base; "followSystem" adds the other
// theme under prefers-color-scheme.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
const out = join(root, "app", "tokens.css");
const iconOut = join(root, "app", "icon.svg");

const VIEW_MIN = 390; // iPhone 13 CSS width: phone sizes apply at and below this
const VIEW_MAX = 1440; // desktop sizes apply at and above this
const BODY_CONTRAST_MIN = 4.5; // WCAG AA, body text
const LARGE_CONTRAST_MIN = 3; // WCAG AA, large text and UI parts

const lum = (hex) => {
  const c = [0, 2, 4].map((i) => parseInt(hex.replace("#", "").slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// sRGB mix, used only to CHECK that derived greys stay readable; the CSS itself uses color-mix().
const mix = (a, b, t) =>
  "#" + [0, 2, 4].map((i) => {
    const x = parseInt(a.slice(1).slice(i, i + 2), 16), y = parseInt(b.slice(1).slice(i, i + 2), 16);
    return Math.round(x * t + y * (1 - t)).toString(16).padStart(2, "0");
  }).join("");

const rem = (px) => `${+(px / 16).toFixed(4)}rem`;
const fluid = (a, b) => {
  if (a === b) return rem(a);
  const slope = (b - a) / (VIEW_MAX - VIEW_MIN);
  const base = a - slope * VIEW_MIN;
  return `clamp(${rem(a)}, calc(${rem(base)} + ${+(slope * 100).toFixed(4)}vw), ${rem(b)})`;
};
const fonts = (list) => list.map((f) => (f.includes(" ") ? `"${f}"` : f)).join(", ");

// The colour block of one theme: every value that changes between light and dark, with its contrast floors checked.
function palette(tokens, config, theme) {
  const c = tokens.color[theme];
  const accent = config.accent || tokens.color.accent;
  const onAccent = [c.text, c.background].sort((x, y) => contrast(y, accent) - contrast(x, accent))[0];
  const mutedText = mix(c.text, c.background, 0.68);
  const checks = [
    [`${theme}: text on background`, contrast(c.text, c.background), BODY_CONTRAST_MIN],
    [`${theme}: muted text on background`, contrast(mutedText, c.background), BODY_CONTRAST_MIN],
    [`${theme}: text on accent`, contrast(onAccent, accent), BODY_CONTRAST_MIN],
    [`${theme}: accent on background (large text, UI)`, contrast(accent, c.background), LARGE_CONTRAST_MIN],
  ];
  const failed = checks.filter(([, v, min]) => v < min);
  if (failed.length) throw new Error("contrast below floor: " + failed.map(([n, v, m]) => `${n} ${v.toFixed(2)} < ${m}`).join("; "));
  // A device drawn in ink on paper; on a dark page the same ink would be a white phone, so the frame is a lifted charcoal
  // and its shadow falls in black rather than glowing in the text colour.
  const dark = theme === "dark";
  const lines = [
    `  --background: ${c.background};`,
    `  --foreground: ${c.text};`,
    `  --primary: ${accent};`,
    `  --primary-foreground: ${onAccent}; /* ${contrast(onAccent, accent).toFixed(1)}:1 */`,
    `  --accent: ${config.accent ? "color-mix(in oklab, var(--primary) 16%, var(--background))" : c.accentSoft};`,
    `  --border: ${c.border};`,
    `  --muted-foreground: color-mix(in srgb, var(--foreground) 68%, var(--background)); /* ${contrast(mutedText, c.background).toFixed(1)}:1 */`,
    `  --frame: ${dark ? "color-mix(in oklab, var(--foreground) 22%, var(--background))" : "var(--foreground)"};`,
    // The ink band (notice strip, the night section): ink on paper in light; in dark a lifted charcoal, never a white slab.
    `  --ink: ${dark ? "color-mix(in oklab, var(--foreground) 9%, var(--background))" : "var(--foreground)"};`,
    `  --ink-foreground: ${dark ? "var(--foreground)" : "var(--background)"};`,
    `  --frame-shadow: 0 1.5rem 3.5rem -1.5rem color-mix(in oklab, ${dark ? "#000 80%" : "var(--foreground) 42%"}, transparent);`,
    `  color-scheme: ${theme};`,
  ];
  return { lines, checks };
}

export function build(tokens, config) {
  const theme = config.theme === "dark" ? "dark" : "light";
  const other = theme === "light" ? "dark" : "light";
  const base = palette(tokens, config, theme);
  // kit.config.json "followSystem": the visitor's system setting picks the other theme too.
  const alt = config.followSystem ? palette(tokens, config, other) : null;
  const checks = [...base.checks, ...(alt ? alt.checks : [])];
  const accent = config.accent || tokens.color.accent;
  const c = tokens.color[theme];

  const p = tokens.size.phone, d = tokens.size.desktop;
  const geo = (a, b) => Math.sqrt(a * b); // sizes between two measured steps are derived, never picked
  const lines = [
    "/* GENERATED by scripts/tokens.mjs from design/tokens.json + kit.config.json. Do not edit by hand. */",
    `/* source sha256 ${tokens._source.sha256} */`,
    ":root {",
    `  --font-display: ${fonts(tokens.font.display)};`,
    `  --font-data: ${fonts(tokens.font.mono)};`,
    `  --size-h1: ${fluid(p.h1, d.h1)};`,
    `  --size-h2: ${fluid(p.h2, d.h2)};`,
    `  --size-h3: ${fluid(p.h3, d.h3)};`,
    `  --size-lead: ${fluid(geo(p.body, p.h3), geo(d.body, d.h3))}; /* derived: sqrt(body × h3) */`,
    `  --size-body: ${fluid(p.body, d.body)};`,
    `  --size-note: ${fluid(geo(p.body, p.small), geo(d.body, d.small))}; /* derived: sqrt(body × small) */`,
    `  --size-small: ${fluid(p.small, d.small)};`,
    `  --space-unit: ${rem(tokens.space.unit)};`,
    `  --space-section: ${rem(tokens.space.section)};`,
    `  --content-max: ${rem(tokens.space.contentMax)};`,
    `  --touch-min: ${rem(44)}; /* WCAG 2.5.5 target size */`,
    `  --radius: ${rem(config.radius)};`,
    ...base.lines,
    "  --accent-foreground: var(--foreground);",
    "  --input: color-mix(in oklab, var(--foreground) 28%, var(--background));",
    "  --ring: var(--foreground);",
    "  --card: var(--background);",
    "  --card-foreground: var(--foreground);",
    "  --popover: var(--background);",
    "  --popover-foreground: var(--foreground);",
    "  --secondary: color-mix(in oklab, var(--foreground) 6%, var(--background));",
    "  --secondary-foreground: var(--foreground);",
    "  --muted: color-mix(in oklab, var(--foreground) 4%, var(--background));",
    "  --destructive: var(--primary);",
    "}",
    ...(alt ? [`@media (prefers-color-scheme: ${other}) {`, "  :root {", ...alt.lines.map((l) => "  " + l), "  }", "}"] : []),
  ];
  // The favicon cannot read CSS variables, so it is generated from the same values.
  // The mark is a chat bubble with one yes in it.
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M6 2h12a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4h-5l-5.2 4.3A.5.5 0 0 1 7 21.9V18H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="${accent}"/><path d="m7.5 10 3.2 3.2L16.8 7" fill="none" stroke="${c.background}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;
  return { css: lines.join("\n") + "\n", icon, checks };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { css, icon, checks } = build(read("design/tokens.json"), read("kit.config.json"));
  if (process.argv.includes("--check")) {
    const same = [[out, css], [iconOut, icon]].every(([file, text]) => existsSync(file) && readFileSync(file, "utf8") === text);
    if (!same) {
      console.error("app/tokens.css or app/icon.svg is stale. Run: npm run tokens");
      process.exit(1);
    }
  } else {
    writeFileSync(out, css);
    writeFileSync(iconOut, icon);
    for (const [name, v, min] of checks) console.log(`${v.toFixed(2)}:1  (floor ${min})  ${name}`);
    console.log("wrote app/tokens.css and app/icon.svg");
  }
}
