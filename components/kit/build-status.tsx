import { demo } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { Badge } from "@/components/ui/badge";

const variant = { works: "default", scripted: "secondary", notBuilt: "outline" } as const;

/** "What is real in this build": the honest limits, low on the page. */
export async function BuildStatus() {
  const { t } = await getT();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-0 text-left text-sm">
        <thead>
          <tr className="border-b border-foreground">
            <th scope="col" className="py-3 pr-4 font-semibold">{t("build.part")}</th>
            <th scope="col" className="py-3 pr-4 font-semibold">{t("build.state")}</th>
            <th scope="col" className="py-3 font-semibold max-sm:hidden">{t("build.note")}</th>
          </tr>
        </thead>
        <tbody>
          {demo.build.map((row) => (
            <tr key={row.id} className="border-b align-top">
              <th scope="row" className="py-3 pr-4 font-medium">
                {t(`build.${row.id}`)}
                <span className="mt-1 block font-normal text-muted-foreground sm:hidden">{t(`build.${row.id}Note`)}</span>
              </th>
              <td className="py-3 pr-4">
                <Badge variant={variant[row.state]}>{t(`build.${row.state}`)}</Badge>
              </td>
              <td className="py-3 text-muted-foreground max-sm:hidden">{t(`build.${row.id}Note`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
