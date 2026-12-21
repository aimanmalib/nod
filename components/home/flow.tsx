import type { ReactNode } from "react";
import Link from "next/link";
import nod from "@/config/nod.json";
import { WEB_CALL } from "@/src/config/voice-schema";
import { demo, scenarioById } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import type { RunState } from "@/lib/machine";
import { DecisionCard } from "@/components/product/screens";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const hero = scenarioById(demo.hero.scenario);
// The card as the manager first sees it: sent, not yet decided.
const asked: RunState = { phase: "running", step: hero.steps.indexOf("decided"), auto: false, runId: 0, decision: "approved" };

function Row({ title, body, children, action }: { title: string; body: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid gap-x-16 gap-y-8 border-t border-foreground py-10 lg:grid-cols-2 lg:py-14">
      <div>
        <h3 className="text-3xl font-bold tracking-display">{title}</h3>
        <p className="mt-4 max-w-prose text-muted-foreground">{body}</p>
        {action}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The guest's contact in Kipps: the custom fields the server writes, filled for the hero request. */
async function Contact() {
  const { t } = await getT();
  const fields = Object.entries(nod.kipps.contacts.fields);
  return (
    <div className="rounded-xl border bg-background p-5 sm:p-6">
      <p className="text-sm text-muted-foreground">{t("flow.saveLabel")}</p>
      <p className="mt-1 text-xl font-semibold">{hero.booking.guest}</p>
      <dl className="mt-4">
        {fields.map(([key, field]) => (
          <div key={key} className="flex items-baseline justify-between gap-4 border-t py-2 font-mono text-sm">
            <dt className="text-muted-foreground">{field.name}</dt>
            <dd className="text-right font-semibold">{demo.contact[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {t("flow.tag")} <span className="rounded-md bg-secondary px-2 py-1 font-mono text-xs break-all">{demo.contact.tag}</span>
      </p>
    </div>
  );
}

/** The follow-up schedule, read from the same config the server's timer reads. Steps due at the same minute share a row. */
async function Ladder() {
  const { t } = await getT();
  const minutes = [...new Set(nod.sla.ladder.map((step) => step.at_min))];
  // Said beside the voice step while it reaches no phone: switched off, or waiting for a call made in the browser.
  const voiceNote = !nod.sla.voice_enabled ? "flow.off" : nod.kipps.voice.route === WEB_CALL ? "flow.noPhone" : null;
  const label = (action: string) => (action === "expire" ? t("flow.expire") : t(`live.step.${action}`));
  return (
    <div>
      <p className="text-sm text-muted-foreground">{t("flow.followLabel")}</p>
      <ol className="mt-3">
        {minutes.map((at) => (
          <li key={at} className="grid grid-cols-[6em_minmax(0,1fr)] items-baseline border-b py-3">
            <span className="font-mono font-semibold">{t("flow.minutes", { n: at })}</span>
            <ul>
              {nod.sla.ladder.filter((step) => step.at_min === at).map(({ action }) => (
                <li key={action} className="flex flex-wrap items-center gap-2">
                  {label(action)}
                  {action === "voice_call" && voiceNote && <Badge variant="outline">{t(voiceNote)}</Badge>}
                </li>
              ))}
            </ul>
          </li>
        ))}
        <li className="grid grid-cols-[6em_minmax(0,1fr)] items-baseline py-3">
          <span className="font-mono font-semibold">{t("flow.csatAt", { n: nod.csat.delay_min })}</span>
          <span>{t("flow.csat")}</span>
        </li>
      </ol>
    </div>
  );
}

/** Save, action, follow-up: the three things the track asks for, each beside the thing it leaves behind. */
export async function Flow() {
  const { t } = await getT();
  return (
    <>
      <h2 className="mb-10 text-3xl font-bold tracking-display">{t("flow.title")}</h2>
      <Row title={t("flow.saveTitle")} body={t("flow.saveBody")}>
        <Contact />
      </Row>
      <Row title={t("flow.actionTitle")} body={t("flow.actionBody")}>
        <div role="img" aria-label={t("flow.actionLabel")}>
          <div aria-hidden="true" className="@container max-w-form">
            <DecisionCard run={asked} scenario={hero} />
          </div>
        </div>
      </Row>
      <Row
        title={t("flow.followTitle")}
        body={t("flow.followBody")}
        action={
          <Button asChild variant="outline" className="mt-6 h-auto min-h-touch max-w-full py-2 whitespace-normal">
            <Link href="/stage" prefetch={false}>{t("flow.cta")}</Link>
          </Button>
        }
      >
        <Ladder />
      </Row>
    </>
  );
}
