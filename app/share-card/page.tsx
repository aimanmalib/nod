import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { Logo, Mark } from "@/components/kit/logo";
import { Stamp } from "@/components/kit/stamp";

export const metadata: Metadata = { robots: { index: false } };

// Source of the share card and the home-screen icon. `npm run og` screenshots the two boxes into
// public/og.png (1200×630) and app/apple-icon.png (180×180), so both follow the tokens and the copy.
export default async function ShareCardPage() {
  const { t } = await getT();
  return (
    <main className="flex flex-col items-start gap-8 p-8">
      <div data-og="card" className="flex aspect-[1200/630] w-300 flex-col justify-between border-b-8 border-primary bg-background p-16">
        <div className="flex items-center justify-between">
          <Logo className="text-3xl" />
          <Stamp className="text-3xl">{t("stamp.approved")}</Stamp>
        </div>
        <p className="max-w-240 text-7xl font-bold tracking-display">{t("hero.title")}</p>
        <p className="max-w-240 text-xl text-muted-foreground">{t("hero.lead")}</p>
      </div>
      <div data-og="icon" className="grid size-45 place-items-center bg-background">
        <Mark className="size-32" />
      </div>
    </main>
  );
}
