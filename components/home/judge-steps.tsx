import { ArrowRight } from "lucide-react";
import { config } from "@/lib/config";
import { getT } from "@/lib/i18n-server";
import { whatsappChat } from "@/lib/whatsapp";
import { ChatQr } from "@/components/product/chat-qr";

/** Where to go next. The chat and the video appear only once each has an address (NOD_WA_NUMBER, kit.config.json video).
 *  On a wide screen the chat also shows as a QR code: a judge on a laptop opens it with the phone they will chat from. */
export async function JudgeSteps() {
  const { t } = await getT();
  const steps = [
    { id: "whatsapp", href: whatsappChat(t("judge.whatsappText")) },
    { id: "video", href: config.video || null },
    { id: "stage", href: "/stage" },
    { id: "try", href: "/try" },
    { id: "board", href: "/board" },
  ].filter((step) => step.href);
  return (
    <ul data-testid="judge-steps">
      {steps.map(({ id, href }) => (
        <li key={id} className="border-t border-foreground last:border-b">
          <a href={href!} className="group grid min-h-touch grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 py-5 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto]">
            <span className="text-xl font-semibold underline-offset-4 group-hover:underline">{t(`judge.${id}`)}</span>
            <span className="text-muted-foreground max-lg:row-start-2">{t(`judge.${id}Body`)}</span>
            <span className="flex items-center gap-6 max-lg:row-span-2">
              {id === "whatsapp" && <ChatQr href={href!} className="hidden size-32 md:block" />}
              <ArrowRight aria-hidden="true" className="size-6 shrink-0 transition-transform group-hover:translate-x-1" />
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}
