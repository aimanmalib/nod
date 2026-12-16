// Phone numbers never reach the event log, an export or evidence/ (D-N11). A run of 10 or more digits, with the usual
// separators, is treated as a phone number and masked to its last two digits: "+•• ••••• •••42".
// Calendar dates ("2026-12-16", also next to a time or another date), booking codes and amounts stay as they are.

const PHONE = /\+?\d[\d\s().-]{8,}\d/g;
const DATE = /(\b(?:19|20)\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b)/;

const maskRun = (run: string) => {
  const digits = run.replace(/\D/g, "");
  return digits.length < 10 ? run : `+•• ••••• •••${digits.slice(-2)}`;
};

export function maskPhones(text: string): string {
  // split() with a capture group keeps the dates at the odd positions.
  return text
    .split(DATE)
    .map((part, i) => (i % 2 ? part : part.replace(PHONE, maskRun)))
    .join("");
}

/** Mask every string inside a JSON-shaped value. */
export function maskDeep<T>(value: T): T {
  if (typeof value === "string") return maskPhones(value) as T;
  if (Array.isArray(value)) return value.map(maskDeep) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, maskDeep(v)])) as T;
  return value;
}

export const hasPhone = (text: string) => maskPhones(text) !== text;
