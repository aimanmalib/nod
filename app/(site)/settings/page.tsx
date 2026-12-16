import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { config } from "@/lib/config";
import { LadderGroup, PropertyGroup, RulesGroup } from "@/components/product/settings-sections";
import { CreditsGroup, LangGroup, LimitsGroup } from "@/components/product/settings-more";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t("settings.title")} – ${config.name}` };
}

/** Read only: the rules, minutes, prices and texts Nod runs on, each with the file it comes from. */
export default async function SettingsPage() {
  const { t, locale } = await getT();
  return (
    <div className="mx-auto max-w-content px-5 pt-8 sm:px-8 lg:pt-14">
      <header className="pb-10">
        <h1 className="text-3xl font-bold tracking-display text-balance">{t("settings.title")}</h1>
        <p className="mt-3 max-w-prose text-lg text-muted-foreground">{t("settings.lead")}</p>
      </header>
      <RulesGroup t={t} />
      <LadderGroup t={t} />
      <PropertyGroup t={t} />
      <LimitsGroup t={t} />
      <CreditsGroup t={t} locale={locale} />
      <LangGroup t={t} />
    </div>
  );
}
