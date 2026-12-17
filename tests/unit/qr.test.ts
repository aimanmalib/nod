import { expect, test } from "vitest";
import { encode } from "uqr";
import { qrShape } from "@/lib/qr";

const href = `https://wa.me/${["1", "555", "0100", "000"].join("")}?text=judge%20mode`;
const dark = (path: string) => new Set([...path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map((m) => `${m[1]},${m[2]}`));

test("the QR path draws exactly the dark modules of the encoded link, inside a four-module quiet zone", () => {
  const { size, path } = qrShape(href);
  const { data } = encode(href, { ecc: "M", border: 0 });
  expect(size).toBe(data.length + 8);
  const drawn = dark(path);
  const expected = new Set<string>();
  data.forEach((row, y) => row.forEach((on, x) => on && expected.add(`${x + 4},${y + 4}`)));
  expect(drawn).toEqual(expected);
  // nothing inside the quiet zone; the three finder corners are dark
  for (const cell of drawn) {
    const [x, y] = cell.split(",").map(Number);
    expect(x >= 4 && y >= 4 && x < size - 4 && y < size - 4).toBe(true);
  }
  for (const corner of ["4,4", `${size - 5},4`, `4,${size - 5}`]) expect(drawn.has(corner)).toBe(true);
});

test("a different text gives a different code", () => {
  expect(qrShape(href).path).not.toBe(qrShape(href.replace("judge", "guest")).path);
});
