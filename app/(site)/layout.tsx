import type { ReactNode } from "react";
import { getT } from "@/lib/i18n-server";
import { NoticeBar, SiteFooter, SiteHeader } from "@/components/kit/site-chrome";

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const { t } = await getT();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-lg focus:bg-background focus:px-4 focus:py-3 focus:font-semibold">
        {t("nav.skip")}
      </a>
      <NoticeBar />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
