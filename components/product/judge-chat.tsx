import { MessageCircle } from "lucide-react";
import { getT } from "@/lib/i18n-server";
import { whatsappChat } from "@/lib/whatsapp";
import { ChatQr } from "@/components/product/chat-qr";

/** On the live desk: the way to put a request on it yourself. Absent until the chat has an address (NOD_WA_NUMBER). */
export async function JudgeChat() {
  const { t } = await getT();
  const href = whatsappChat(t("judge.whatsappText"));
  if (!href) return null;
  return (
    <section data-testid="judge-chat" aria-labelledby="judge-chat-title" className="mt-8 flex items-center gap-6 border-y border-foreground py-5">
      <ChatQr href={href} label={t("judge.qrLabel")} className="hidden size-28 md:block" />
      <div className="min-w-0">
        <h2 id="judge-chat-title" className="text-xl font-semibold text-balance">{t("judge.boardChat")}</h2>
        <p className="mt-1 max-w-prose text-muted-foreground">{t("judge.boardChatBody")}</p>
        <a href={href} className="mt-3 inline-flex min-h-touch items-center gap-2 font-semibold underline underline-offset-4">
          <MessageCircle aria-hidden="true" className="size-5 shrink-0" />
          {t("judge.whatsapp")}
        </a>
      </div>
    </section>
  );
}
