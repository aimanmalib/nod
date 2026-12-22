import { expect, test } from "vitest";
import { config } from "@/lib/config";
import { youtubeEmbed, youtubeId } from "@/lib/youtube";

const ID = "a1B2-c3_D4e";

test("the id is read from every form of a YouTube address, and from nothing else", () => {
  for (const url of [`https://youtu.be/${ID}`, `https://youtu.be/${ID}?t=3`, `https://www.youtube.com/watch?v=${ID}&t=1`, `https://m.youtube.com/watch?v=${ID}`, `https://youtube.com/embed/${ID}`, `https://www.youtube.com/shorts/${ID}`])
    expect(youtubeId(url), url).toBe(ID);
  for (const url of ["", "not a url", "https://youtu.be/", "https://youtu.be/short", `https://example.com/watch?v=${ID}`, `https://youtube.com.example.org/embed/${ID}`, "https://www.youtube.com/@someone"])
    expect(youtubeId(url), url).toBeNull();
});

test("the player is the no-cookie one", () => {
  expect(new URL(youtubeEmbed(ID)).hostname).toBe("www.youtube-nocookie.com");
});

test("a video set in kit.config.json is one the page can play", () => {
  if (config.video) expect(youtubeId(config.video)).not.toBeNull();
});
