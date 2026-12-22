import type { ReactNode } from "react";
import { cn } from "cn";
import type { T } from "@/lib/i18n";
import type { Brief } from "@/src/escalation/brief";
import { CHAT } from "@/src/kipps/cards";
import { Stamp } from "@/components/kit/stamp";
import { Badge } from "@/components/ui/badge";

// The read-only half of /d/<token>: who asks, in their own words and in English, what was tried, the rule, the suggestion.
// The order is the card's order (DESIGN.md "The manager's card"); its sentences stay English, its labels follow the page.
// After a decision the same page shows the stamp, who decided and when, and what the guest is told.

export const ACCENT_OUTCOMES = new Set(["approved", "changed", "answered"]);

function Words({ lang, own = false, children }: { lang: string; own?: boolean; children: ReactNode }) {
  return (
    <p lang={lang} className={cn("mt-2 w-fit max-w-full rounded-xl px-4 py-3 text-lg break-words", own ? "rounded-bl-sm bg-accent" : "rounded-br-sm bg-secondary")}>
      {children}
    </p>
  );
}

export function BriefHead({ b, t }: { b: Brief; t: T }) {
  return (
    <header>
      <p className="flex flex-wrap items-center gap-2">
        <Badge variant={b.priority === "P0" || b.priority === "P1" ? "default" : "outline"}>{b.priority}</Badge>
        <span lang="en" className="text-sm font-semibold">
          {b.type.replace(/_/g, " ")}
        </span>
      </p>
      <h1 className="mt-3 text-3xl font-bold tracking-display" tabIndex={-1}>
        {b.decided || b.lapsed ? t("decide.titleDone") : t("decide.title")}
      </h1>
      <p className="mt-2 text-base">
        {b.guest && t("decide.guest", { guest: b.guest })}
        {b.guest && b.room && ", "}
        {b.room && <span className="font-mono">{t("decide.room", { room: b.room })}</span>}
        {b.booking_code && <span className="ml-2 font-mono text-sm text-muted-foreground">{b.booking_code}</span>}
      </p>
    </header>
  );
}

export function BriefBody({ b, t }: { b: Brief; t: T }) {
  const rows: [string, ReactNode, boolean][] = [
    ["asks", b.ask_en, false],
    ["tried", b.tried, false],
    ["policy", b.policy, false],
    ["suggested", b.suggest ? b.suggest.label : null, true],
  ];
  return (
    <>
      {b.guest_text && (
        <figure className="mt-6">
          <figcaption className="text-sm text-muted-foreground">{t("decide.guestWrote")}</figcaption>
          <Words lang={b.guest_lang} own>
            {b.guest_text}
          </Words>
        </figure>
      )}
      <dl className="mt-6 flex flex-col gap-4 border-t pt-5">
        {rows
          .filter(([key, value]) => value || key === "suggested")
          .map(([key, value, strong]) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">{t(`decide.${key}`)}</dt>
              <dd lang="en" className={cn("mt-0.5 break-words", strong ? "text-lg font-bold" : "text-base")}>
                {value ?? <span className="text-base font-normal text-muted-foreground">{t("decide.noSuggestion")}</span>}
              </dd>
            </div>
          ))}
      </dl>
    </>
  );
}

export function Outcome({ b, t, when }: { b: Brief; t: T; when: string }) {
  const d = b.decided;
  return (
    <section aria-labelledby="outcome-title" className="mt-8 rounded-xl border border-foreground p-4" data-outcome={d?.outcome ?? "lapsed"}>
      <h2 id="outcome-title" className="sr-only">
        {t("decide.toldGuest")}
      </h2>
      {d ? (
        <>
          <Stamp tone={ACCENT_OUTCOMES.has(d.outcome) ? "accent" : "ink"}>{t(`decide.stamp.${d.outcome}`)}</Stamp>
          {d.choice && <p className="mt-4 text-base font-semibold">{t("decide.choice", { choice: d.choice.label })}</p>}
          <p className="mt-1 text-sm text-muted-foreground">{t(d.by_voice ? "decide.decidedByVoice" : "decide.decidedBy", { manager: d.by === CHAT ? t("decide.byChat") : d.by, time: when })}</p>
        </>
      ) : (
        <p className="text-base">{t("decide.lapsed")}</p>
      )}
      {b.reply && (
        <figure className="mt-5">
          <figcaption className="text-sm text-muted-foreground">{t("decide.toldGuest")}</figcaption>
          <Words lang={b.reply_lang}>{b.reply}</Words>
        </figure>
      )}
    </section>
  );
}
