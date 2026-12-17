import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "cn";
import { demo, type Lane } from "@/lib/config";
import { getT } from "@/lib/i18n-server";

const LANES: readonly Lane[] = ["whatsapp", "kipps", "server"];
// Class names written out, so Tailwind sees them.
const START = ["col-start-1", "col-start-2", "col-start-3"];
const SPAN = ["", "", "col-span-2", "col-span-3"];

/** The architecture as a sequence: three lanes, one bar per message, the arrow at the end that receives it. */
export async function RouteMap() {
  const { t } = await getT();
  return (
    <div className="rounded-xl border border-foreground">
      <div aria-hidden="true" className="grid grid-cols-3 border-b border-foreground text-center text-xs font-semibold sm:text-base">
        {LANES.map((lane) => (
          <p key={lane} className="border-l px-1 py-4 first:border-l-0 sm:px-4">{t(`route.${lane}`)}</p>
        ))}
      </div>
      <ol className="relative py-4">
        <li aria-hidden="true" role="presentation" className="pointer-events-none absolute inset-0 grid grid-cols-3">
          {LANES.map((lane) => (
            <span key={lane} className="border-l first:border-l-0" />
          ))}
        </li>
        {demo.route.map((hop) => {
          const from = LANES.indexOf(hop.from);
          const to = LANES.indexOf(hop.to);
          const right = to > from;
          const Arrow = right ? ArrowRight : ArrowLeft;
          const toPerson = hop.to === "whatsapp";
          return (
            <li key={hop.id} className="relative grid grid-cols-3 px-2 py-2 sm:px-4">
              <span className="sr-only">{t("route.hop", { from: t(`route.${hop.from}`), to: t(`route.${hop.to}`) })}: </span>
              <span
                className={cn(
                  "flex min-h-touch items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium sm:px-5 sm:text-base",
                  START[Math.min(from, to)],
                  SPAN[Math.abs(to - from) + 1],
                  right ? "justify-between" : "flex-row-reverse justify-between text-right",
                  toPerson ? "bg-foreground text-background" : "bg-secondary",
                )}
              >
                {t(`route.${hop.id}`)}
                <Arrow aria-hidden="true" className="size-5 shrink-0" />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
