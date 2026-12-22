"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { demo, scenarioById } from "@/lib/config";
import { reduce, idle } from "@/lib/machine";
import { youtubeEmbed, youtubeId } from "@/lib/youtube";
import { useT } from "@/components/kit/providers";
import { DecisionCard } from "@/components/product/screens";

const scenario = scenarioById(demo.hero.scenario);
const decided = reduce(idle, { type: "finish" }, scenario);

/**
 * The demo video, played on the page. Nothing is asked from YouTube until the visitor taps: the poster is the product's own
 * decision card, so it cannot go out of date. No address in kit.config.json, or not a YouTube one: nothing is drawn.
 */
export function DemoVideo({ url }: { url: string }) {
  const { t } = useT();
  const [playing, setPlaying] = useState(false);
  const id = youtubeId(url);
  if (!id) return null;
  return (
    <figure className="mt-8 max-w-prose" data-testid="demo-video">
      <div className="aspect-video overflow-hidden rounded-xl bg-ink text-ink-foreground">
        {playing ? (
          <iframe
            ref={(el) => el?.focus()}
            src={youtubeEmbed(id)}
            title={t("judge.video")}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="size-full"
          />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="group relative block size-full cursor-pointer overflow-hidden rounded-xl text-left -outline-offset-4 focus-visible:outline-ink-foreground">
            <span aria-hidden="true" className="absolute top-6 -right-6 block w-1/2 rotate-3 text-foreground sm:top-10 sm:right-8 sm:w-2/5">
              <span className="@container block">
                <DecisionCard run={decided} scenario={scenario} rows={["suggested"]} />
              </span>
            </span>
            <span className="absolute inset-y-0 left-0 flex w-1/2 flex-col justify-between p-4 sm:p-8">
              <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground transition-transform group-hover:scale-105 motion-reduce:transition-none sm:size-20">
                <Play aria-hidden="true" className="size-6 fill-current sm:size-8" />
              </span>
              <span className="text-xl font-semibold">{t("judge.video")}</span>
            </span>
          </button>
        )}
      </div>
      <figcaption className="mt-3 text-sm text-muted-foreground">{t("judge.videoBody")}</figcaption>
    </figure>
  );
}
