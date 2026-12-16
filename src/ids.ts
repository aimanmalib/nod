import { randomUUID } from "node:crypto";

// Ids the desk makes up itself: a prefix and 16 random letters, e.g. "pay_ckfpmhjabnoedgli". Letters only, so an id can never hold
// a run of digits that the phone check in src/events/mask.ts would read as a phone number. Use this for every generated id.

const LETTERS = "abcdefghijklmnop"; // one letter per hex digit

export const newId = (prefix: string) =>
  `${prefix}_${randomUUID()
    .replace(/-/g, "")
    .slice(0, 16)
    .replace(/./g, (h) => LETTERS[parseInt(h, 16)])}`;
