"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/kit/providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// /board/learned in the browser (PRD §5.6, D28): the owner types the admin token, the page reads GET /api/learn and each
// answer still in use gets an undo button that calls DELETE /api/learn/<id>. The token is kept in this tab only
// (sessionStorage), sent as a Bearer header to this server, never put in a URL. A refused token answers 404 like any path.

type Row = { id: string; question_en: string; answer_en: string; taught_by: string; created_at: string; revoked_at: string | null };
type State = { kind: "locked" } | { kind: "loading" } | { kind: "denied" } | { kind: "failed" } | { kind: "open"; rows: Row[] };

const KEY = "nod.admin";

export function LearnedAnswers({ timeZone }: { timeZone: string }) {
  const { t, locale } = useT();
  const [token, setToken] = useState("");
  const [state, setState] = useState<State>({ kind: "locked" });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; ok: boolean } | null>(null);
  const when = new Intl.DateTimeFormat(locale === "ms" ? "ms-MY" : "en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });
  const time = (iso: string) => when.format(new Date(iso));

  const load = useCallback(async (tok: string) => {
    setState({ kind: "loading" });
    try {
      const r = await fetch("/api/learn", { cache: "no-store", headers: { authorization: `Bearer ${tok}` } });
      if (r.status === 404) return setState({ kind: "denied" });
      if (!r.ok) throw new Error(String(r.status));
      const body = (await r.json()) as { answers: Row[] };
      sessionStorage.setItem(KEY, tok);
      setState({ kind: "open", rows: body.answers });
    } catch {
      setState({ kind: "failed" });
    }
  }, []);

  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      setToken(saved);
      void load(saved);
    }
  }, [load]);

  const revoke = async (id: string) => {
    setBusy(id);
    setNote(null);
    let ok = false;
    try {
      const r = await fetch(`/api/learn/${encodeURIComponent(id)}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
      // Read the body to the end: Chromium reports an unread response as an aborted request.
      ok = r.ok && ((await r.json()) as { revoked?: boolean }).revoked === true;
    } catch {
      ok = false;
    }
    setBusy(null);
    setNote({ id, ok });
    await load(token);
  };

  const lock = () => {
    sessionStorage.removeItem(KEY);
    setToken("");
    setNote(null);
    setState({ kind: "locked" });
  };

  if (state.kind !== "open") {
    const error = state.kind === "denied" ? t("learned.denied") : state.kind === "failed" ? t("learned.failed") : "";
    return (
      <form
        className="flex max-w-md flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) void load(token.trim());
        }}
      >
        <label htmlFor="admin-token" className="text-sm font-semibold">
          {t("learned.tokenLabel")}
        </label>
        <Input
          id="admin-token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          required
          value={token}
          onChange={(e) => setToken(e.target.value)}
          aria-describedby="admin-token-hint admin-token-error"
          aria-invalid={state.kind === "denied" || undefined}
          className="min-h-touch text-base"
        />
        <p id="admin-token-hint" className="text-sm text-muted-foreground">
          {t("learned.tokenHint")}
        </p>
        <p id="admin-token-error" role="alert" className={cn("text-sm font-semibold", error && "rounded-lg border border-foreground px-3 py-2")}>
          {error}
        </p>
        <Button type="submit" size="lg" disabled={state.kind === "loading"} className="w-full sm:w-auto">
          {state.kind === "loading" ? t("learned.loading") : t("learned.open")}
        </Button>
      </form>
    );
  }

  const active = state.rows.filter((r) => !r.revoked_at).length;
  return (
    <div data-testid="learned-list">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-foreground pb-3">
        <p className="font-mono text-sm tabular-nums" data-testid="learned-count">
          {t("learned.count", { active, revoked: state.rows.length - active })}
        </p>
        <Button type="button" variant="outline" onClick={lock} className="min-h-touch">
          {t("learned.lock")}
        </Button>
      </div>
      <p role="status" className="min-h-6 pt-3 text-sm font-semibold">
        {note ? (note.ok ? t("learned.done") : t("learned.revokeFailed")) : ""}
      </p>
      {state.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed px-5 py-6 text-muted-foreground">{t("learned.empty")}</p>
      ) : (
        <ol className="divide-y border-b">
          {state.rows.map((r) => (
            <li key={r.id} data-learned={r.id} data-state={r.revoked_at ? "revoked" : "active"} className="grid gap-4 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
              <dl className={cn("grid min-w-0 gap-3", r.revoked_at && "text-muted-foreground")}>
                <div className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{t("learned.question")}</dt>
                  <dd className="mt-1 text-lg font-semibold text-pretty break-words">{r.question_en}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-sm text-muted-foreground">{t("learned.answer")}</dt>
                  <dd className={cn("mt-1 max-w-prose text-pretty break-words", r.revoked_at && "line-through decoration-1")}>{r.answer_en}</dd>
                </div>
                <dd className="text-sm text-muted-foreground">{t("learned.taught", { time: time(r.created_at), by: r.taught_by })}</dd>
              </dl>
              <div className="flex flex-col items-start gap-2 md:items-end">
                <span className={cn("rounded-full border px-3 py-1 text-sm font-semibold", r.revoked_at ? "border-border text-muted-foreground" : "border-foreground")} data-testid="learned-state">
                  {r.revoked_at ? t("learned.revoked", { time: time(r.revoked_at) }) : t("learned.active")}
                </span>
                {!r.revoked_at && (
                  <Button type="button" variant="outline" disabled={busy !== null} onClick={() => void revoke(r.id)} className="min-h-touch">
                    {busy === r.id ? t("learned.revoking") : t("learned.revoke")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
