import { encode } from "uqr";

// A QR code as one SVG path, so it draws in the page's own colours and needs no client script.
// The quiet zone is four modules wide, as the QR standard asks, so a phone camera finds the code on any background.
const QUIET = 4;

export type QrShape = { size: number; path: string };

/** The dark modules of `text` as `M x y h1 v1 h-1 z` squares, on a grid `size` modules wide (quiet zone included). */
export function qrShape(text: string): QrShape {
  const { data } = encode(text, { ecc: "M", border: 0 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }),
  );
  return { size: data.length + QUIET * 2, path };
}
