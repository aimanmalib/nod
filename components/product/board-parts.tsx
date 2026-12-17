"use client";

import { ArrowUpRight, Timer } from "lucide-react";
import type { Item, Kpis as KpiData, Settled, Tail as TailRow } from "@/src/board/read";
import { useT } from "@/components/kit/providers";
import { Badge } from "@/components/ui/badge";

// The pieces of /board. Wording from messages/*.json; request types, ladder steps and outcomes reuse the keys the settings
// page and the decision page already use, so one word names one thing everywhere.

export type Fmt = { time: (iso: string) => string; now: number };

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function LaneHead({ id, title, count, lead }: { id: string; title: string; count: number; lead: string }) {
  return (
    <div className="mb-5">
      <h2 id={id} className="flex items-baseline gap-3 text-xl font-semibold">
        {title}
        <span className="font-mono text-base tabular-nums text-muted-foreground" data-testid={`${id}-count`}>
          {count}
        </span>
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{lead}</p>
    </div>
  );
}

function Fact({ label, value, note, testId, className = "" }: { label: string; value: string; note: string; testId: string; className?: string }) {
  return (
    <div className={`min-w-0 border-t border-foreground pt-3 ${className}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-mono text-3xl font-semibold tabular-nums" data-testid={testId}>
        {value}
      </dd>
      <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}

export function Kpis({ k }: { k: KpiData }) {
  const { t, locale } = useT();
  const day = (iso: string) => new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(iso));
  const none = t("live.kpi.none");
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-5">
      <Fact
        testId="kpi-self"
        label={t("live.kpi.self")}
        value={k.self.pct === null ? none : `${k.self.pct}%`}
        note={t("live.kpi.selfNote", { settled: k.self.settled, total: k.self.settled + k.self.asked })}
      />
      <Fact
        testId="kpi-human"
        label={t("live.kpi.human")}
        value={k.human_median_s === null ? none : t("live.kpi.seconds", { n: Math.round(k.human_median_s) })}
        note={t("live.kpi.humanNote", { n: k.human_n })}
      />
      <Fact
        testId="kpi-csat"
        label={t("live.kpi.csat")}
        value={k.csat.median === null ? none : `${k.csat.median}/5`}
        note={t("live.kpi.csatNote", { answered: k.csat.answered, asked: k.csat.asked })}
      />
      <Fact
        testId="kpi-recall"
        label={t("live.kpi.recall")}
        value={k.recall ? `${k.recall.escalated}/${k.recall.must}` : none}
        note={k.recall ? t("live.kpi.recallNote", { date: day(k.recall.at) }) : none}
      />
      <Fact
        testId="kpi-credits"
        className="max-lg:col-span-2"
        label={t("live.kpi.credits")}
        value={k.credits ? String(k.credits.balance) : none}
        note={k.credits ? t("live.kpi.creditsNote") : t("live.kpi.creditsUnknown")}
      />
    </dl>
  );
}

/** The SLA ladder for one request: one segment per step, the fired ones in ink, the next one in the accent. */
function Rail({ it }: { it: Item }) {
  const { t } = useT();
  return (
    <ol className="mt-4 flex gap-1" aria-label={t("live.waiting.ladder")}>
      {it.ladder.map((a, i) => (
        <li key={`${a}-${i}`} className="min-w-0 flex-1" data-step={i < it.step ? "done" : i === it.step ? "next" : "later"}>
          <span className={`block h-1.5 rounded-full ${i < it.step ? "bg-foreground" : i === it.step ? "bg-primary" : "bg-secondary"}`} />
          <span className="sr-only">{t(`live.step.${a}`)}</span>
        </li>
      ))}
    </ol>
  );
}

function Meta({ it }: { it: Item }) {
  const { t } = useT();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-semibold">{t(`settings.types.${it.type}`)}</span>
      {it.room && <span className="font-mono">{t("live.room", { room: it.room })}</span>}
      {it.booking_code && <span className="font-mono text-xs text-muted-foreground">{it.booking_code}</span>}
      {it.priority === "P0" && <Badge>{t("live.urgent")}</Badge>}
      {it.fast_clock && <Badge variant="outline">{t("live.fastClock")}</Badge>}
    </p>
  );
}

export function WaitingCard({ it, fmt }: { it: Item; fmt: Fmt }) {
  const { t } = useT();
  const left = it.next ? Date.parse(it.next.due_at) - fmt.now : 0;
  return (
    <li className="rounded-xl border px-5 py-4" data-request={it.id} data-state={it.state}>
      <Meta it={it} />
      {it.ask && <p className="mt-2 text-lg text-pretty">{it.ask}</p>}
      <Rail it={it} />
      <p className="mt-3 flex items-center gap-2 text-sm">
        <Timer aria-hidden="true" className="size-4 shrink-0" />
        <span className="tabular-nums" data-testid="countdown">
          {it.next ? (left > 0 ? t(`decide.next.${it.next.action}`, { left: clock(left) }) : t("decide.dueNow")) : t(`live.state.${it.state}`)}
        </span>
      </p>
      {it.sent_at && <p className="mt-1 text-xs text-muted-foreground">{t("decide.waitingSince", { time: fmt.time(it.sent_at) })}</p>}
    </li>
  );
}

export function DecidedCard({ it, fmt }: { it: Item; fmt: Fmt }) {
  const { t } = useT();
  const word = it.outcome ? t(`live.outcome.${it.outcome}`) : t(`live.state.${it.state}`);
  return (
    <li className="py-4" data-request={it.id} data-outcome={it.outcome ?? ""}>
      <div className="flex items-start justify-between gap-4">
        <Meta it={it} />
        <Badge variant={it.outcome === "approved" || it.outcome === "changed" ? "default" : "secondary"}>{word}</Badge>
      </div>
      {it.ask && <p className="mt-1 text-pretty text-muted-foreground">{it.ask}</p>}
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {it.human_s !== null && <span className="font-semibold tabular-nums">{t("live.humanTime", { n: it.human_s })}</span>}
        {it.decided_at && <span className="text-muted-foreground">{fmt.time(it.decided_at)}</span>}
      </p>
      {it.contact && (
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">{t("live.contactTag")}</span>
          <code className="font-mono text-xs">{it.contact.tag}</code>
          <a href={it.contact.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-touch items-center gap-1 font-semibold underline underline-offset-4">
            {t("live.contactOpen")}
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </p>
      )}
    </li>
  );
}

export function SettledRow({ s, fmt }: { s: Settled; fmt: Fmt }) {
  const { t } = useT();
  return (
    <li className="flex items-baseline justify-between gap-4 py-3 text-sm" data-settled={s.id}>
      <span className="min-w-0">
        <span className="font-semibold">{s.type ? t(`settings.types.${s.type}`) : t("live.settled.question")}</span>
        {s.booking_code && <span className="ml-3 font-mono text-xs text-muted-foreground">{s.booking_code}</span>}
      </span>
      <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{fmt.time(s.at)}</span>
    </li>
  );
}

export function Tail({ events, fmt }: { events: TailRow[]; fmt: Fmt }) {
  const { t } = useT();
  return (
    <section aria-labelledby="lane-log" className="mt-section">
      <LaneHead id="lane-log" title={t("live.log.title")} count={events.length} lead={t("live.log.lead")} />
      {events.length ? (
        <ol className="overflow-hidden rounded-xl bg-secondary px-5 py-3 font-mono text-xs" data-testid="event-tail">
          {events.map((e) => (
            <li key={e.id} data-event={e.kind} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-1 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <span className="tabular-nums text-muted-foreground">{fmt.time(e.at)}</span>
              <span className="truncate">{e.kind}</span>
              <span className="text-muted-foreground max-sm:col-start-2">{e.booking_code ?? ""}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-muted-foreground">{t("live.log.empty")}</p>
      )}
    </section>
  );
}
