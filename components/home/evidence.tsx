import { cn } from "cn";
import suite from "@/evidence/suite/offline-202612171836.json";
import board from "@/evidence/board.json";
import { getT } from "@/lib/i18n-server";

// Every number here is computed from the two evidence files above, bundled at build time. tests/unit/board.test.ts fails when a
// newer suite file is committed without moving the import in src/board/evidence.ts; tests/unit/home.test.ts ties this one to it.
const GROUPS = ["escalate", "resolve", "needs_info", "teach", "followup"] as const;
const FILL = { escalate: "bg-primary", resolve: "bg-foreground", needs_info: "border-2 border-foreground", teach: "border-2 border-primary", followup: "bg-muted-foreground" };
const slowest = Math.max(...board.runs.map((run) => run.ms));

export async function Evidence() {
  const { t, locale } = await getT();
  const seconds = (slowest / 1000).toLocaleString(locale === "ms" ? "ms-MY" : "en-GB", { maximumFractionDigits: 1 });
  const { total, passed, categories, scenarios, wrong_escalations: wrong } = suite;
  return (
    <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
      <div>
        <h2 className="text-3xl font-bold tracking-display">{t("tested.title", { passed, total })}</h2>
        <p className="mt-4 max-w-prose text-muted-foreground">{t("tested.lead")}</p>
        <p className="mt-4 max-w-prose text-muted-foreground">
          {t("tested.wrong", { n: wrong })} {t("tested.board", { seconds, n: board.runs.length })}
        </p>
      </div>
      <div>
        <div role="img" aria-label={t("tested.grid", { passed, total })} className="grid grid-cols-10 gap-1.5 sm:gap-2" data-testid="suite-grid">
          {GROUPS.flatMap((group) => scenarios.filter((s) => s.category === group)).map((s) => (
            <span key={s.id} data-passed={s.passed} className={cn("aspect-square rounded-sm", FILL[s.category as (typeof GROUPS)[number]], !s.passed && "opacity-30")} />
          ))}
        </div>
        <dl className="mt-6">
          {GROUPS.map((group) => (
            <div key={group} className="flex items-center gap-3 border-t py-2.5 text-sm">
              <span aria-hidden="true" className={cn("size-4 shrink-0 rounded-sm", FILL[group])} />
              <dt className="min-w-0 flex-1">{t(`tested.${group}`)}</dt>
              <dd className="font-mono font-semibold whitespace-nowrap">{t("tested.group", { passed: categories[group].passed, total: categories[group].total })}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
