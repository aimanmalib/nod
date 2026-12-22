import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { readBrief, type BriefResult } from "@/src/escalation/brief";
import { nodContext } from "@/src/kipps/desk";
import { Mark } from "@/components/kit/logo";
import { LangToggle } from "@/components/kit/lang-toggle";
import { BriefBody, BriefHead, Outcome } from "@/components/product/decision-brief";
import { DecisionActions } from "@/components/product/decision-actions";
import { JudgeReturn } from "@/components/product/judge-return";
import { VoiceCall } from "@/components/product/voice-call";
import { DecisionTimer } from "@/components/product/decision-timer";

// /d/<token>: the manager's decision page, opened from the WhatsApp card (PRD §5.4, D-N02). Phone first: it opens in WhatsApp's
// in-app browser. Reading it never uses the link up; only a decision does (src/escalation/decide.ts). No site navigation here:
// the page has one job. Not indexed, and the token never leaves in a Referer header.

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("decide.metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

type Props = { params: Promise<{ token: string }> };

const timeIn = (zone: string) => (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(new Date(iso));

export default async function DecisionPage({ params }: Props) {
  const { token } = await params;
  const { t, locale } = await getT();
  let result: BriefResult | { ok: false; reason: "unavailable" };
  let property = { name: "", timezone: "UTC" };
  try {
    const ctx = nodContext();
    property = ctx.policy.property;
    result = readBrief(ctx, decodeURIComponent(token), locale);
  } catch (e) {
    console.error("nod: decision page without a desk:", e instanceof Error ? e.message : e);
    result = { ok: false, reason: "unavailable" };
  }
  const time = timeIn(property.timezone);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-form items-center justify-between gap-3 px-4 py-2">
          <span className="flex min-w-0 items-center gap-2 font-semibold">
            <Mark className="size-7" />
            <span className="truncate">{property.name}</span>
          </span>
          <LangToggle />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-form flex-1 px-4 pt-6 pb-section">
        {!result.ok ? (
          <section data-problem={result.reason}>
            <h1 className="text-3xl font-bold tracking-display">{t("decide.problemTitle")}</h1>
            <p className="mt-3 max-w-prose text-base">{t(`decide.problem.${result.reason}`)}</p>
          </section>
        ) : (
          <article data-state={result.brief.decided || result.brief.lapsed ? "decided" : "open"}>
            <BriefHead b={result.brief} t={t} />
            <BriefBody b={result.brief} t={t} />
            {result.brief.decided || result.brief.lapsed ? (
              <>
                <Outcome b={result.brief} t={t} when={result.brief.decided ? time(result.brief.decided.at) : ""} />
                <JudgeReturn code={result.brief.chat_code} t={t} />
              </>
            ) : (
              <>
                <DecisionTimer since={result.brief.sent_at ? time(result.brief.sent_at) : null} next={result.brief.next} serverNow={Date.now()} />
                <DecisionActions
                  token={decodeURIComponent(token)}
                  suggest={result.brief.suggest}
                  offers={result.brief.offers}
                  reasons={result.brief.reasons}
                  answer={result.brief.answer}
                />
                <p className="mt-6 text-sm text-muted-foreground">{t("decide.linkUntil", { time: time(result.brief.link_until) })}</p>
              </>
            )}
            {/* Last and always at the same place, so a decision made on the call does not cut the agent off mid-sentence. */}
            <VoiceCall token={decodeURIComponent(token)} offered={result.brief.call} done={Boolean(result.brief.decided || result.brief.lapsed)} />
          </article>
        )}
      </main>

      <footer className="border-t">
        <p className="mx-auto max-w-form px-4 py-4 text-sm text-muted-foreground">{t("decide.fictional")}</p>
      </footer>
    </div>
  );
}
