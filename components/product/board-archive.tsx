"use client";

import { ChevronDown } from "lucide-react";
import type { Archive } from "@/src/board/read";
import { useT } from "@/components/kit/providers";
import { DecidedCard, type Fmt } from "@/components/product/board-parts";

// Earlier test runs (Z9 and T12, D93 and D144): requests from before config/nod.json board.archive_before, and judge-mode
// requests nobody answered. A section of its own under both lanes, closed by default so a visitor sees today's desk first. The
// line under the title keeps the count, and how many got no answer, in view. Nothing is deleted and the KPIs above count them.

export function BoardArchive({ archive, fmt, day }: { archive: Archive; fmt: Fmt; day: (iso: string) => string }) {
  const { t } = useT();
  const { before, after_min: min, n, unanswered, items } = archive;
  return (
    <details className="group mt-section border-y border-foreground" data-testid="board-archive">
      <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 py-5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <h2 className="text-xl font-semibold">{t("live.archive.title")}</h2>
          <span className="mt-1 block text-sm text-muted-foreground tabular-nums" data-testid="board-archive-count">
            {t("live.archive.count", { n, unanswered })}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-6 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="pb-4">
        <p className="max-w-prose text-sm text-muted-foreground">
          {before && `${t("live.archive.before", { date: day(before) })} `}
          {min !== null && `${t("live.archive.judge", { n: min })} `}
          {t("live.archive.kept")}
          {items.length < n && ` ${t("live.archive.newest", { n: items.length })}`}
        </p>
        <ol className="mt-3 grid divide-y lg:grid-cols-2 lg:gap-x-10">
          {items.map((it) => (
            <DecidedCard key={it.id} it={it} fmt={fmt} />
          ))}
        </ol>
      </div>
    </details>
  );
}
