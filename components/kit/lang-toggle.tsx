"use client";

import { useRouter } from "next/navigation";
import { cn } from "cn";
import { config } from "@/lib/config";
import { LOCALE_COOKIE } from "@/lib/i18n";
import { useT } from "@/components/kit/providers";

const SHORT: Record<string, string> = { en: "EN", ms: "BM" };
const YEAR_SECONDS = 60 * 60 * 24 * 365;

export function LangToggle() {
  const { locale, t } = useT();
  const router = useRouter();
  const choose = (next: string) => {
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${YEAR_SECONDS}; samesite=lax`;
    router.refresh();
  };
  return (
    <div role="group" aria-label={t("nav.language")} className="flex rounded-lg border border-input p-0.5">
      {config.locales.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={locale === code}
          onClick={() => choose(code)}
          className={cn(
            "h-touch min-w-touch rounded-md px-2 text-sm font-semibold",
            locale === code ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {SHORT[code] ?? code.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
