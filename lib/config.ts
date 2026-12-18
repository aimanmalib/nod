import kit from "@/kit.config.json";
import raw from "@/data/demo.json";
import type { Outcome, Path, Timings } from "@/lib/machine";

// Identity of this entry (name, URL, event, accent, radius) lives in kit.config.json.
export const config = kit as {
  name: string;
  slug: string;
  url: string;
  repo: string;
  slides: string;
  video: string;
  event: string;
  track: string;
  defaultLocale: string;
  locales: string[];
  theme: "light" | "dark";
  /** Also follow the visitor's system light/dark setting (tokens emit the other theme under prefers-color-scheme). */
  followSystem?: boolean;
  accent: string;
  radius: number;
};

/** Public address. KIT_URL overrides kit.config.json for local checks and previews; production reads the file. */
export const siteUrl = (process.env.KIT_URL || config.url).replace(/\/$/, "");

export type Card = { asks: string; tried: string; policy: string; suggested: string };
export type Scenario = Path & {
  id: string;
  booking: { code: string; guest: string; room: string };
  /** BCP 47 tag of the guest's own words, so a screen reader pronounces them properly. */
  lang: string;
  ask: string;
  ack?: string;
  reply: Partial<Record<Outcome, string>>;
  card?: Card;
};
export type BoardRow = { code: string; guest: string; room: string; status: Outcome };
export type StatusRow = { id: string; state: "live" | "ready" | "tested" | "waiting" | "off" | "mock" | "scripted" };
export type Lane = "whatsapp" | "kipps" | "server";

// Everything the demo plays (steps, timings, conversations, seed rows) lives in data/demo.json. All of it is fictional.
export const demo = raw as {
  property: { name: string; manager: string; backup: string };
  hero: { scenario: string };
  steps: Timings;
  scenarios: Scenario[];
  clock: { startsAt: string };
  board: { closedBefore: number; rows: BoardRow[] };
  build: StatusRow[];
  /** The idea sheet's five "every submission must show" lines; words in must.<id>* of messages/*.json. */
  mustShow: (StatusRow & { evidence: string[] })[];
  /** The night the pitch describes: one guest writing into silence. */
  night: { lang: string; messages: { at: string; text: string }[]; seenAt: string };
  /** The guest's Kipps contact after the hero request, one value per custom field in config/nod.json kipps.contacts.fields. */
  contact: Record<string, string>;
  /** Who talks to whom for one escalated request, in order. */
  route: { id: string; from: Lane; to: Lane }[];
  /** Question ids; the words are faq.<id> and faq.<id>A in messages/*.json. */
  faq: string[];
};

export const scenarioById = (id: string) => demo.scenarios.find((s) => s.id === id) ?? demo.scenarios[0];
