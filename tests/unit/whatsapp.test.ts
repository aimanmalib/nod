import { expect, test } from "vitest";
import { whatsappChat } from "@/lib/whatsapp";

test("the chat link exists only for a usable number", () => {
  const digits = ["91", "90000", "00042"];
  expect(whatsappChat("judge mode", `+${digits.join(" ")}`)).toBe(`https://wa.me/${digits.join("")}?text=judge%20mode`);
  for (const bad of ["", "123", "not a number", `${digits.join("")}<script>`]) expect(whatsappChat("judge mode", bad)).toBeNull();
});
