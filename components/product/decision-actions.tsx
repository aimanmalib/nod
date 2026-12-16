"use client";

import { useActionState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "cn";
import { decide, type DecideState } from "@/app/d/[token]/actions";
import type { Option } from "@/src/escalation/brief";
import { useT } from "@/components/kit/providers";
import { Button } from "@/components/ui/button";

// The manager's four answers on /d/<token> (PRD §5.4): Approve in one tap; Change, Decline and Take over each open in place
// (one at a time: <details name>) and need a second, explicit tap. Plain forms, so the page works in WhatsApp's in-app browser
// even before its script has loaded. Only one button on the screen carries the accent colour.

export type ActionsProps = { token: string; suggest: Option | null; offers: Option[]; reasons: Option[]; answer: boolean };

const GROUP = "decision";

function Panel({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details name={GROUP} className="group rounded-xl border border-foreground">
      <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
        {summary}
        <ChevronDown aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="border-t px-4 pt-3 pb-4">{children}</div>
    </details>
  );
}

function Choices({ legend, name, options, pill = false }: { legend: string; name: string; options: Option[]; pill?: boolean }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm text-muted-foreground">{legend}</legend>
      <div className={cn("flex gap-2", pill ? "flex-wrap" : "flex-col")}>
        {options.map((o, i) => (
          <label key={o.id} className="relative min-w-0 cursor-pointer">
            <input type="radio" name={name} value={o.id} defaultChecked={i === 0} required className="peer sr-only" />
            <span
              className={cn(
                "flex min-h-touch items-center border border-input text-sm peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                pill ? "rounded-xl px-4 py-2 font-semibold" : "rounded-lg px-3 py-2",
              )}
            >
              {o.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DecisionActions({ token, suggest, offers, reasons, answer }: ActionsProps) {
  const { t, locale } = useT();
  const [state, action, pending] = useActionState<DecideState, FormData>(decide, { error: null });
  const hidden = (outcome: string) => (
    <>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="outcome" value={outcome} />
    </>
  );
  const submit = (label: string, primary = false) => (
    <Button type="submit" size="lg" variant={primary ? "default" : "outline"} disabled={pending} className="w-full">
      {primary && <Check aria-hidden="true" />}
      {pending ? t("decide.sending") : label}
    </Button>
  );

  return (
    <section aria-labelledby="actions-title" className="mt-8">
      <h2 id="actions-title" className="text-xl font-bold tracking-display">
        {t("decide.actions")}
      </h2>
      <p role="alert" className={cn("text-sm font-semibold", state.error && "mt-3 rounded-lg border border-foreground px-3 py-2")}>
        {state.error ? t(`decide.problem.${state.error}`) : ""}
      </p>

      <div className="mt-4 flex flex-col gap-3">
        {answer ? (
          <form action={action} className="flex flex-col gap-3">
            {hidden("answered")}
            <label htmlFor="answer_en" className="text-sm font-semibold">
              {t("decide.answerLabel")}
            </label>
            <textarea
              id="answer_en"
              name="answer_en"
              lang="en"
              required
              rows={4}
              maxLength={2000}
              aria-describedby="answer-hint"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-base"
            />
            <p id="answer-hint" className="text-sm text-muted-foreground">
              {t("decide.answerHint")}
            </p>
            <label className="flex min-h-touch cursor-pointer items-start gap-3">
              <input type="checkbox" name="save" defaultChecked aria-describedby="save-hint" className="mt-1 size-5 shrink-0 accent-foreground" />
              <span>
                <span className="block text-base font-semibold">{t("decide.save")}</span>
                <span id="save-hint" className="block text-sm text-muted-foreground">
                  {t("decide.saveHint")}
                </span>
              </span>
            </label>
            {submit(t("decide.answerSubmit"), true)}
          </form>
        ) : suggest ? (
          <form action={action} className="flex flex-col gap-2">
            {hidden("approved")}
            {submit(t("decide.approve"), true)}
            <p className="text-sm text-muted-foreground">{t("decide.approveWhat")}</p>
          </form>
        ) : null}

        {offers.length > 0 && (
          <Panel summary={t("decide.change")}>
            <form action={action} className="flex flex-col gap-4" lang={locale}>
              {hidden("changed")}
              <Choices legend={t("decide.changeLegend")} name="offer" options={offers} />
              {submit(t("decide.changeSubmit"))}
            </form>
          </Panel>
        )}

        {reasons.length > 0 && (
          <Panel summary={t("decide.decline")}>
            <form action={action} className="flex flex-col gap-4">
              {hidden("declined")}
              <Choices legend={t("decide.declineLegend")} name="reason" options={reasons} pill />
              {submit(t("decide.declineSubmit"))}
            </form>
          </Panel>
        )}

        <Panel summary={t("decide.takeOver")}>
          <form action={action} className="flex flex-col gap-4">
            {hidden("taken_over")}
            <p className="text-sm">{t("decide.takeOverWhat")}</p>
            {submit(t("decide.takeOverSubmit"))}
          </form>
        </Panel>
      </div>
    </section>
  );
}
