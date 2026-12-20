"use client";

import { useEffect, useRef, useState } from "react";
import type { Board } from "@/src/board/read";
import { useT } from "@/components/kit/providers";
import { DecidedCard, Kpis, LaneHead, SettledRow, Tail, WaitingCard, type Fmt } from "@/components/product/board-parts";
import { BoardArchive } from "@/components/product/board-archive";

// /board in the browser: the first render is the server's read, then /api/board every poll_ms (PRD §5.10, H6 ≤ 3 s).
// Countdowns tick every second against the server's clock (offset measured once), so a phone with a wrong clock still
// counts down to the due time the server holds. A failed poll keeps the last board on screen and says so.

export function LiveBoard({ initial, pollMs, serverNow, timeZone }: { initial: Board | null; pollMs: number; serverNow: number; timeZone: string }) {
  const { t, locale } = useT();
  const [board, setBoard] = useState(initial);
  const [failed, setFailed] = useState(initial === null);
  const [now, setNow] = useState(serverNow);
  const offset = useRef(serverNow - Date.now());

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    // A poll still in flight when the visitor leaves is aborted first: WebKit reports a request cut by navigation as an error.
    let ctrl: AbortController | null = null;
    const leave = () => {
      stop = true;
      ctrl?.abort();
    };
    window.addEventListener("pagehide", leave);
    const poll = async () => {
      ctrl = new AbortController();
      try {
        const r = await fetch("/api/board", { cache: "no-store", signal: ctrl.signal });
        if (!r.ok) throw new Error(String(r.status));
        const next = (await r.json()) as Board;
        if (stop) return;
        offset.current = Date.parse(next.now) - Date.now();
        setBoard(next);
        setFailed(false);
      } catch {
        if (!stop) setFailed(true);
      }
      if (!stop) timer = setTimeout(poll, pollMs);
    };
    timer = setTimeout(poll, pollMs);
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
      clearTimeout(timer);
      clearInterval(tick);
    };
  }, [pollMs]);

  const time = new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone });
  const zoned = new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZone, timeZoneName: "short" });
  const fmt: Fmt = { time: (iso) => time.format(new Date(iso)), now };
  const dayFmt = new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone, timeZoneName: "short" });
  const day = (iso: string) => dayFmt.format(new Date(iso));

  if (!board) {
    return (
      <p role="alert" className="max-w-prose rounded-xl border px-5 py-4">
        {t("live.unavailable")}
      </p>
    );
  }

  return (
    <div data-testid="live-board" data-last-event={board.last_event}>
      <p className="mb-6 text-sm text-muted-foreground" data-testid="freshness">
        {failed
          ? t("live.stale", { time: zoned.format(new Date(board.now)), seconds: Math.round(pollMs / 1000) })
          : t("live.updated", { time: zoned.format(new Date(board.now)) })}
      </p>
      <Kpis k={board.kpis} />

      <div className="mt-section grid gap-x-10 gap-y-14 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section aria-labelledby="lane-waiting" data-lane="waiting">
          <LaneHead id="lane-waiting" title={t("live.waiting.title")} count={board.waiting.length} lead={t("live.waiting.lead")} />
          {board.waiting.length ? (
            <ol className="flex flex-col gap-4">
              {board.waiting.map((it) => (
                <WaitingCard key={it.id} it={it} fmt={fmt} />
              ))}
            </ol>
          ) : (
            <p className="rounded-xl border border-dashed px-5 py-6 text-muted-foreground">
              {t("live.waiting.empty")}{" "}
              <a href="/try" className="font-semibold text-foreground underline underline-offset-4">
                {t("live.waiting.emptyLink")}
              </a>
            </p>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-14">
          <section aria-labelledby="lane-decided" data-lane="decided">
            <LaneHead id="lane-decided" title={t("live.decided.title")} count={board.decided.length} lead={t("live.decided.lead")} />
            {board.decided.length ? (
              <ol className="divide-y border-y">
                {board.decided.map((it) => (
                  <DecidedCard key={it.id} it={it} fmt={fmt} />
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground">{t("live.decided.empty")}</p>
            )}
            {board.archive ? <BoardArchive archive={board.archive} fmt={fmt} day={day} /> : null}
          </section>
          <section aria-labelledby="lane-settled" data-lane="settled">
            <LaneHead id="lane-settled" title={t("live.settled.title")} count={board.settled.length} lead={t("live.settled.lead")} />
            {board.settled.length ? (
              <ol className="divide-y border-y">
                {board.settled.map((s) => (
                  <SettledRow key={s.id} s={s} fmt={fmt} />
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground">{t("live.settled.empty")}</p>
            )}
          </section>
        </div>
      </div>

      <Tail events={board.events} fmt={fmt} />
    </div>
  );
}
