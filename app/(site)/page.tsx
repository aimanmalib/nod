import Link from "next/link";
import { demo, scenarioById } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { BuildStatus } from "@/components/kit/build-status";
import { Button } from "@/components/ui/button";
import { HeroCard, HeroPhone, HeroRail, HeroRun } from "@/components/product/hero-run";

const section = "mx-auto max-w-content px-5 sm:px-8";
// A long translation wraps inside the button instead of pushing the page wider than a small phone.
const cta = "h-auto min-h-13 max-w-full py-2 text-center whitespace-normal max-sm:w-full";

// First screen, in the order a stranger reads it: ONE sentence that names the problem, what the product is, the product
// itself (in a frame on a laptop, as its key card on a phone), the one thing to click, then how it works in one sentence.
export default async function Home() {
  const { t } = await getT();

  return (
    <>
      <HeroRun>
        <section className={`${section} pt-4 lg:pt-6`}>
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
            <div className="min-w-0">
              <h1 className="text-7xl font-bold tracking-display">{t("hero.title")}</h1>
              <p className="mt-4 max-w-prose text-muted-foreground lg:mt-6 lg:text-lg">{t("hero.lead")}</p>
              <div className="mt-4">
                <HeroCard />
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2.5 lg:mt-8">
                <Button asChild size="lg" className={cta}>
                  <Link href="/try" prefetch={false}>{t("hero.primary")}</Link>
                </Button>
                <Button asChild size="lg" variant="outline" className={cta}>
                  <Link href="/stage" prefetch={false}>{t("hero.secondary")}</Link>
                </Button>
              </div>
              <div className="mt-8 max-w-prose border-l-2 border-primary pl-4">
                <p>{t("hero.how")}</p>
                <p className="mt-2 text-sm text-muted-foreground">{t("hero.proofTry")}</p>
              </div>
            </div>
            <HeroPhone />
          </div>
          <div className="mt-10 border-t border-foreground pt-6 lg:mt-6">
            <HeroRail />
          </div>
        </section>
      </HeroRun>

      <section className={`${section} mt-section pt-section`}>
        <h2 className="text-3xl font-bold tracking-display">{t("how.title")}</h2>
        <p className="mt-3 text-lg text-muted-foreground">{t("how.lead")}</p>
        <ol className="mt-10 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-5">
          {scenarioById(demo.hero.scenario).steps.map((id) => (
            <li key={id} className="border-t border-foreground pt-4">
              <h3 className="font-semibold">{t(`steps.${id}.label`)}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t(`steps.${id}.detail`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className={`${section} mt-section pt-section`}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 className="text-3xl font-bold tracking-display">{t("endings.title")}</h2>
            <p className="mt-3 text-lg text-muted-foreground">{t("endings.lead")}</p>
            <Button asChild variant="outline" className="mt-6">
              <Link href="/stage" prefetch={false}>{t("endings.cta")}</Link>
            </Button>
          </div>
          <dl className="flex flex-col">
            {(["auto", "silent"] as const).map((id) => (
              <div key={id} className="border-t border-foreground py-5">
                <dt className="text-xl font-semibold">{t(`endings.${id}Title`)}</dt>
                <dd className="mt-2 max-w-prose text-muted-foreground">{t(`endings.${id}Body`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={`${section} mt-section pt-section`}>
        <h2 className="text-3xl font-bold tracking-display">{t("build.title")}</h2>
        <p className="mt-3 mb-8 text-lg text-muted-foreground">{t("build.lead")}</p>
        <BuildStatus />
      </section>
    </>
  );
}
