/** The video id in a YouTube address (youtu.be/ID, /watch?v=ID, /embed/ID, /shorts/ID), or null for anything else. */
export function youtubeId(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  const id =
    host === "youtu.be" ? path[0]
    : host === "youtube.com" || host === "youtube-nocookie.com" ? (url.searchParams.get("v") ?? (["embed", "shorts"].includes(path[0]) ? path[1] : undefined))
    : undefined;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** The player without tracking cookies until it plays. */
export const youtubeEmbed = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
