import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { config } from "@/lib/config";
import { settings } from "@/src/config/load";
import { LearnedAnswers } from "@/components/product/learned-answers";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t("learned.metaTitle")} – ${config.name}`, robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** The owner's undo for answers a manager taught once (PRD §5.6). Admin token only; the page itself holds no data. */
export default async function LearnedPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-content px-5 pt-8 sm:px-8 lg:pt-14">
      <header className="pb-8">
        <h1 className="text-3xl font-bold tracking-display text-balance">{t("learned.title")}</h1>
        <p className="mt-3 max-w-prose text-lg text-muted-foreground">{t("learned.lead")}</p>
      </header>
      <LearnedAnswers timeZone={settings.nod.sla.office_hours.timezone} />
    </div>
  );
}
