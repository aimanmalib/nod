import { cn } from "cn";
import { demo } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { Badge } from "@/components/ui/badge";

const variant = {
  live: "default",
  ready: "default",
  tested: "secondary",
  mock: "secondary",
  scripted: "secondary",
  waiting: "outline",
  off: "outline",
} as const;

/** Parts that run for real get an outlined card on a phone; the rest (tested, mock, replay) a quiet filled one. */
const REAL: readonly string[] = ["live", "ready"];

/** How each part is used and how real it is today: a table, or one card per part on a phone. Data in data/demo.json `build`. */
export async function BuildStatus() {
  const { t } = await getT();
  return (
    <>
      <ul className="flex flex-col gap-3 sm:hidden" data-testid="build-cards">
        {demo.build.map((row) => (
          <li key={row.id} className={cn("rounded-xl border px-5 py-4", REAL.includes(row.state) ? "border-foreground" : "border-transparent bg-secondary")}>
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h3 className="text-xl font-semibold">{t(`build.${row.id}`)}</h3>
              <Badge variant={REAL.includes(row.state) ? "default" : "outline"} className="text-sm">{t(`build.${row.state}`)}</Badge>
            </div>
            <p className="mt-2 text-muted-foreground">{t(`build.${row.id}Note`)}</p>
          </li>
        ))}
      </ul>
      <table className="w-full min-w-0 text-left max-sm:hidden">
        <thead>
          <tr className="border-b border-foreground">
            <th scope="col" className="py-3 pr-4 font-semibold">{t("build.part")}</th>
            <th scope="col" className="py-3 pr-4 font-semibold">{t("build.state")}</th>
            <th scope="col" className="py-3 font-semibold">{t("build.note")}</th>
          </tr>
        </thead>
        <tbody>
          {demo.build.map((row) => (
            <tr key={row.id} className="border-b align-top">
              <th scope="row" className="py-4 pr-4 font-semibold">
                {t(`build.${row.id}`)}
              </th>
              <td className="py-3 pr-4">
                <Badge variant={variant[row.state]}>{t(`build.${row.state}`)}</Badge>
              </td>
              <td className="py-3 text-muted-foreground">{t(`build.${row.id}Note`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
