import Link from "next/link";
import { config } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { BuildStatus } from "@/components/kit/build-status";
import { Evidence } from "@/components/home/evidence";
import { Faq } from "@/components/home/faq";
import { DemoVideo } from "@/components/home/demo-video";
import { Flow } from "@/components/home/flow";
import { JudgeSteps } from "@/components/home/judge-steps";
import { MustShow } from "@/components/home/must-show";
import { Problem } from "@/components/home/problem";
import { RouteMap } from "@/components/home/route-map";
import { Button } from "@/components/ui/button";
import { HeroCard, HeroPhone, HeroRail, HeroRun } from "@/components/product/hero-run";

const section = "mx-auto max-w-content px-5 sm:px-8";
const block = `${section} mt-section pt-section`;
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

      <Problem />

      <section className={block}>
        <Flow />
      </section>

      <section className={block} id="must-show">
        <h2 className="text-3xl font-bold tracking-display">{t("must.title")}</h2>
        <p className="mt-3 mb-8 max-w-prose text-lg text-muted-foreground">{t("must.lead")}</p>
        <MustShow />
      </section>

      <section className={block}>
        <h2 className="text-3xl font-bold tracking-display">{t("judge.title")}</h2>
        <DemoVideo url={config.video} />
        <div className="mt-8">
          <JudgeSteps />
        </div>
      </section>

      <section className={block}>
        <h2 className="text-3xl font-bold tracking-display">{t("build.title")}</h2>
        <p className="mt-3 mb-8 text-lg text-muted-foreground">{t("build.lead")}</p>
        <BuildStatus />
      </section>

      <section className={block}>
        <h2 className="text-3xl font-bold tracking-display">{t("route.title")}</h2>
        <p className="mt-3 mb-8 max-w-prose text-lg text-muted-foreground">{t("route.lead")}</p>
        <RouteMap />
      </section>

      <section className={block}>
        <Evidence />
      </section>

      <section className={block}>
        <Faq />
      </section>
    </>
  );
}
