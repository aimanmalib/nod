import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { Gallery } from "@/components/product/gallery";

export const metadata: Metadata = { robots: { index: false } };

export default async function DevPage() {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-content px-5 pt-8 sm:px-8 lg:pt-12">
      <h1 className="text-3xl font-bold tracking-display">{t("dev.title")}</h1>
      <p className="mt-3 max-w-prose text-lg text-muted-foreground">{t("dev.lead")}</p>
      <Gallery />
    </div>
  );
}
