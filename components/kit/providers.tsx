"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { createT, type Locale, type Messages, type T } from "@/lib/i18n";

const I18n = createContext<{ locale: Locale; t: T } | null>(null);

/** Text for client components. Server components use getT() from lib/i18n-server. */
export function useT() {
  const value = useContext(I18n);
  if (!value) throw new Error("useT must be used inside <Providers>");
  return value;
}

export function Providers({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: createT(messages) }), [locale, messages]);
  return (
    <I18n.Provider value={value}>
      {/* reducedMotion="user": transforms are dropped for people who ask for less motion; state still changes. */}
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </I18n.Provider>
  );
}
