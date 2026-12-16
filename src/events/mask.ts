// Phone numbers never reach the event log, an export or evidence/ (D-N11). A run of 10 or more digits, with the usual
// separators, is treated as a phone number and masked to its last two digits: "+91 98765 43242" → "+•• ••••• •••42".
// Dates ("2026-12-16", 8 digits), booking codes and amounts stay as they are.

const PHONE = /\+?\d[\d\s().-]{8,}\d/g;

export function maskPhones(text: string): string {
  return text.replace(PHONE, (m) => {
    const digits = m.replace(/\D/g, "");
    if (digits.length < 10) return m;
    return `+•• ••••• •••${digits.slice(-2)}`;
  });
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
