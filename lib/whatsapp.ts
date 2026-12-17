// The agent's number is a runtime value (NOD_WA_NUMBER in state/nod.env), never a tracked one (D-N11). Unset or malformed
// means the site does not offer the chat at all, rather than linking to a number that does not answer.
const E164_DIGITS = /^\d{8,15}$/;

/** A wa.me link that opens a chat with `text` typed in, or null. */
export function whatsappChat(text: string, number = process.env.NOD_WA_NUMBER ?? ""): string | null {
  const digits = number.replace(/[\s+()-]/g, "");
  return E164_DIGITS.test(digits) ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
