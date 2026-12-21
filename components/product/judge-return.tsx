import { MessageCircle } from "lucide-react";
import type { T } from "@/lib/i18n";
import { whatsappChat } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";

/** After a judge-mode decision: the way back to the chat where the same person is the guest, with the status question typed in.
 *  Absent on every other request, and until the chat has an address (NOD_WA_NUMBER). */
export function JudgeReturn({ code, t }: { code: string | null; t: T }) {
  if (!code) return null;
  const text = t("decide.statusText", { code });
  const href = whatsappChat(text);
  if (!href) return null;
  return (
    <section data-testid="judge-return" className="mt-6">
      <Button asChild size="lg" className="w-full">
        <a href={href}>
          <MessageCircle aria-hidden="true" />
          {t("decide.backToChat")}
        </a>
      </Button>
      <p className="mt-2 text-sm break-words text-muted-foreground">{t("decide.backToChatHint", { text })}</p>
    </section>
  );
}
