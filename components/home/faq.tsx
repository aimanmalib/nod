import { Plus } from "lucide-react";
import { demo } from "@/lib/config";
import { getT } from "@/lib/i18n-server";

export async function Faq() {
  const { t } = await getT();
  return (
    <div className="grid gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,0.5fr)_minmax(0,1fr)]">
      <h2 className="text-3xl font-bold tracking-display">{t("faq.title")}</h2>
      <div>
        {demo.faq.map((id) => (
          <details key={id} className="group border-t last:border-b">
            <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {t(`faq.${id}`)}
              <Plus aria-hidden="true" className="size-5 shrink-0 transition-transform group-open:rotate-45" />
            </summary>
            <p className="max-w-prose pb-6 text-muted-foreground">{t(`faq.${id}A`)}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
