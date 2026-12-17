import type { Metadata } from "next";
import { getT } from "@/lib/i18n-server";
import { config } from "@/lib/config";
import { readBoard, type Board } from "@/src/board/read";
import { nodContext } from "@/src/kipps/desk";
import { settings } from "@/src/config/load";
import { LiveBoard } from "@/components/product/live-board";
import { JudgeChat } from "@/components/product/judge-chat";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t("live.title")} – ${config.name}`, description: t("live.lead") };
}

/** The live desk: what waits for a manager, what a person decided, what settled itself. Polls /api/board. */
export default async function BoardPage() {
  const { t } = await getT();
  let initial: Board | null = null;
  try {
    initial = readBoard(nodContext());
  } catch (e) {
    console.error("nod: board read failed:", e instanceof Error ? e.message : e);
  }
  return (
    <div className="mx-auto max-w-content px-5 pt-8 sm:px-8 lg:pt-14">
      <header className="pb-8">
        <h1 className="text-3xl font-bold tracking-display text-balance">{t("live.title")}</h1>
        <p className="mt-3 max-w-prose text-lg text-muted-foreground">{t("live.lead")}</p>
        <p className="mt-3">
          <a href="/board/learned" className="inline-flex min-h-touch items-center font-semibold underline underline-offset-4">
            {t("learned.boardLink")}
          </a>
        </p>
        <JudgeChat />
      </header>
      <LiveBoard initial={initial} pollMs={settings.nod.board.poll_ms} serverNow={Date.now()} timeZone={settings.nod.sla.office_hours.timezone} />
    </div>
  );
}
