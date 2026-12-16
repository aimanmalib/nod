import { CONFIG_FILES, settings } from "@/src/config/load";
import type { T } from "@/lib/i18n";
import { Fact, Group } from "@/components/product/settings-parts";

export function LimitsGroup({ t }: { t: T }) {
  const n = settings.nod;
  const min = (v: number) => t("settings.limits.minutes", { n: v });
  const sec = (ms: number) => t("settings.limits.seconds", { n: ms / 1000 });
  return (
    <Group id="limits" title={t("settings.limits.title")} lead={t("settings.limits.lead")} files={[CONFIG_FILES.nod]}>
      <dl>
        <Fact label={t("settings.limits.link")} value={min(n.links.ttl_min)} />
        <Fact label={t("settings.limits.poll")} value={sec(n.board.poll_ms)} />
        <Fact label={t("settings.limits.fastClock")} value={sec(n.fast_clock.real_ms_per_minute)} />
        <Fact label={t("settings.limits.perBooking")} value={String(n.rate_limits.request_action_per_booking_per_hour)} />
        <Fact label={t("settings.limits.perHour")} value={String(n.rate_limits.functions_per_hour)} />
        <Fact label={t("settings.limits.learn")} value={n.learn.jaccard_min.toFixed(2)} />
        <Fact label={t("settings.limits.webChat")} value={String(n.web_chat.turns_per_visitor_per_day)} />
        <Fact label={t("settings.limits.csat")} value={min(n.csat.delay_min)} />
      </dl>
    </Group>
  );
}

const fill = (key: string, i: number) => (key === "judge_reserve" ? "bg-primary" : i % 2 ? "bg-secondary" : "bg-background");

/** The credit plan as one bar: each use is a share of the total, the judge reserve in the accent because it must not be spent. */
export function CreditsGroup({ t, locale }: { t: T; locale: string }) {
  const b = settings.budget;
  const parts = [...Object.entries(b.allocations), ["judge_reserve", b.judge_reserve] as const];
  const total = b.starting_credits;
  const until = new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
    timeZoneName: "short",
  }).format(new Date(b.judge_reserve_locked_until));
  const stops = b.guard.stops.map((s) => t(`settings.credits.stop.${s}`)).join(", ");
  return (
    <Group id="credits" title={t("settings.credits.title")} lead={t("settings.credits.lead", { total, until })} files={[CONFIG_FILES.budget]}>
      <div className="flex h-6 w-full overflow-hidden rounded-md border border-foreground" aria-hidden>
        {parts.map(([key, value], i) => (
          <span
            key={key}
            style={{ width: `${(value / total) * 100}%` }}
            className={`${fill(key, i)} border-r border-foreground last:border-r-0`}
          />
        ))}
      </div>
      <dl className="mt-4">
        {parts.map(([key, value], i) => (
          <div key={key} className="flex items-baseline justify-between gap-4 border-b py-3">
            <dt className="flex min-w-0 items-center gap-2.5 text-muted-foreground">
              <span aria-hidden className={`size-3 shrink-0 rounded-sm border border-foreground ${fill(key, i)}`} />
              {t(`settings.allocations.${key}`)}
            </dt>
            <dd className="font-mono font-semibold tabular-nums">{t("settings.credits.total", { n: value })}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-prose text-sm text-muted-foreground">
        {t("settings.credits.guard", { margin: b.guard.margin_above_reserve, stops })}
      </p>
    </Group>
  );
}

const count = (node: unknown): number => (typeof node === "string" ? 1 : Object.values(node as object).reduce((a, v) => a + count(v), 0));

export function LangGroup({ t }: { t: T }) {
  const langs = Object.entries(settings.lang);
  return (
    <Group id="langs" title={t("settings.langs.title")} lead={t("settings.langs.lead")} files={langs.map(([code]) => CONFIG_FILES.lang(code))}>
      <ul className="grid gap-6 sm:grid-cols-3">
        {langs.map(([code, l]) => (
          <li key={code} className="min-w-0 border-t pt-3">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{t(`settings.langNames.${code}`)}</span>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">{t("settings.langs.texts", { n: count(l) })}</span>
            </p>
            <p className="mt-3 text-xs text-muted-foreground">{t("settings.langs.sample")}</p>
            <p lang={code} className="mt-1 text-sm">{l.hint.sent_to_manager.replace("{eta_min}", String(settings.nod.sla.ladder[0].at_min))}</p>
          </li>
        ))}
      </ul>
    </Group>
  );
}
