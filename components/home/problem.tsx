import { demo } from "@/lib/config";
import { getT } from "@/lib/i18n-server";

/** The night without Nod: one ink band, the guest's messages with nothing under them until morning. */
export async function Problem() {
  const { t } = await getT();
  const { messages, lang, seenAt } = demo.night;
  return (
    <section className="mt-section bg-ink text-ink-foreground">
      <div className="mx-auto grid max-w-content gap-x-16 gap-y-12 px-5 py-section sm:px-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] lg:items-center lg:py-28">
        <div>
          <h2 className="text-7xl font-bold tracking-display">{t("problem.title")}</h2>
          <p className="mt-8 max-w-prose text-lg">{t("problem.lead")}</p>
          <p className="mt-4 max-w-prose text-ink-foreground/75">{t("problem.body")}</p>
        </div>
        <ol aria-label={t("problem.chat", { first: messages[0].at, last: seenAt })} className="flex flex-col gap-7">
          {messages.map((m) => (
            <li key={m.at} className="flex flex-col items-end">
              <p lang={lang} className="max-w-11/12 rounded-xl rounded-br-sm bg-accent px-4 py-3 text-lg text-accent-foreground">
                {m.text}
              </p>
              <p className="mt-2 text-sm text-ink-foreground/75">
                <time className="font-mono">{m.at}</time> {t("problem.unanswered")}
              </p>
            </li>
          ))}
          <li className="border-t border-ink-foreground/30 pt-4">
            <time className="font-mono text-3xl font-semibold">{seenAt}</time>
            <p className="text-ink-foreground/75">{t("problem.seen")}</p>
          </li>
        </ol>
      </div>
    </section>
  );
}
