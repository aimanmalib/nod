"use client";

import { ChevronDown } from "lucide-react";
import type { Archive } from "@/src/board/read";
import { useT } from "@/components/kit/providers";
import { DecidedCard, type Fmt } from "@/components/product/board-parts";

// Earlier test runs (Z9, D93): requests last changed before config/nod.json board.archive_before. Closed by default so a visitor
// sees today's desk first; opening it shows the same rows as the Decided lane. Nothing is deleted and the KPIs above count them.

export function BoardArchive({ archive, fmt, day }: { archive: Archive; fmt: Fmt; day: (iso: string) => string }) {
  const { t } = useT();
  return (
    <details className="group mt-6 rounded-xl border" data-testid="board-archive">
      <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <span>
          {t("live.archive.title")}{" "}
          <span className="font-mono tabular-nums text-muted-foreground" data-testid="board-archive-count">
            {archive.n}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="border-t px-4 pt-3 pb-2">
        <p className="max-w-prose text-sm text-muted-foreground">{t("live.archive.lead", { date: day(archive.before) })}</p>
        <ol className="mt-3 divide-y">
          {archive.items.map((it) => (
            <DecidedCard key={it.id} it={it} fmt={fmt} />
          ))}
        </ol>
      </div>
    </details>
  );
}
