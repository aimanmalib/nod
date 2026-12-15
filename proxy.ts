import { NextResponse } from "next/server";

// Pages carry `no-transform` so a CDN in front (Cloudflare) does not inject its own analytics script into the HTML.
// no-transform also stops the CDN compressing, so the origin must compress: see deploy/route.traefik.tmpl.yaml.
export function proxy() {
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "private, no-cache, no-store, max-age=0, must-revalidate, no-transform");
  return response;
}

export const config = {
  // pages only: skip Next internals and anything with a file extension (fonts, images, icons)
  matcher: ["/((?!_next/|.*\\..*).*)"],
};
