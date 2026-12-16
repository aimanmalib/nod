"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock } from "lucide-react";
import { useT } from "@/components/kit/providers";

// The SLA ladder as the manager sees it: since when the guest waits, and what happens next if nobody decides, counting down.
// The first render uses the server's clock, so the server and the browser print the same text before the countdown starts.

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
};

export function DecisionTimer({ since, next, serverNow }: { since: string | null; next: { action: string; due_at: string } | null; serverNow: number }) {
  const { t } = useT();
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    // Measure the offset once, so a phone whose clock is off still counts down to the server's due time.
    const offset = serverNow - Date.now();
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [serverNow]);
  const left = next ? Date.parse(next.due_at) - now : 0;
  // When a step comes due, read the page again once (the ladder has moved on, or someone else decided meanwhile).
  const router = useRouter();
  const refreshed = useRef<string | null>(null);
  useEffect(() => {
    if (!next || left > 0 || refreshed.current === next.due_at) return;
    refreshed.current = next.due_at;
    // Not cleared when `left` ticks again: the effect re-runs every second and would cancel its own refresh.
    setTimeout(() => router.refresh(), 1500);
  }, [next, left, router]);
  if (!since && !next) return null;
  return (
    <div data-testid="timer" className="mt-6 flex items-start gap-3 rounded-xl bg-secondary px-4 py-3">
      <Clock aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        {since && <p className="text-sm">{t("decide.waitingSince", { time: since })}</p>}
        {next && (
          <p className="text-base font-semibold tabular-nums">
            {left > 0 ? t(`decide.next.${next.action}`, { left: clock(left) }) : t("decide.dueNow")}
          </p>
        )}
      </div>
    </div>
  );
}
