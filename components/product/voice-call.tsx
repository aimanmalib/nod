"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Phone } from "lucide-react";
import { takeCall, type StartedCall } from "@/app/d/[token]/actions";
import { useT } from "@/components/kit/providers";
import { Button } from "@/components/ui/button";

// «Take the call» on /d/<token> (T5, D142). Nothing from Kipps is loaded, and no microphone is asked for, before the tap. During
// the call the page keeps looking for the decision and shows it without a reload; the frame then stays a few seconds, so the
// agent can finish its sentence.

export function VoiceCall({ token, offered, done }: { token: string; offered: boolean; done: boolean }) {
  const { t } = useT();
  const router = useRouter();
  const [call, setCall] = useState<StartedCall | null>(null);
  const [note, setNote] = useState<"callProblem" | "callOver" | null>(null);
  const [starting, start] = useTransition();
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!call) return;
    if (done) {
      // The answer replaces the buttons further up the page: bring it into view.
      document.querySelector("[data-outcome]")?.scrollIntoView({ block: "center" });
      const id = setTimeout(() => setCall(null), call.linger_ms);
      return () => clearTimeout(id);
    }
    title.current?.focus();
    const poll = setInterval(() => router.refresh(), call.poll_ms);
    const over = setTimeout(() => {
      setCall(null);
      setNote("callOver");
    }, call.window_ms);
    return () => {
      clearInterval(poll);
      clearTimeout(over);
    };
  }, [call, done, router]);

  if (!call && (done || !(offered || note))) return null;

  const take = () =>
    start(async () => {
      const started = await takeCall(token).catch(() => null);
      setCall(started);
      setNote(started ? null : "callProblem");
    });

  return (
    <section aria-labelledby="call-title" className="mt-8 border-t pt-6" data-call={call ? "on" : "off"}>
      <h2 id="call-title" ref={title} tabIndex={-1} className="text-xl font-bold tracking-display">
        {t("decide.callTitle")}
      </h2>
      <p role="status" className="mt-2 max-w-prose text-sm text-muted-foreground">
        {t(`decide.${call ? (done ? "callDone" : "callSay") : (note ?? "callWhat")}`)}
      </p>
      {call ? (
        <iframe
          src={call.url}
          title={t("decide.callFrame")}
          allow="microphone; autoplay"
          referrerPolicy="no-referrer"
          height={call.height_px}
          className="mt-4 w-full rounded-xl border bg-background"
        />
      ) : (
        !note && (
          <Button type="button" size="lg" variant="outline" disabled={starting} onClick={take} className="mt-4 w-full">
            <Phone aria-hidden="true" />
            {starting ? t("decide.callStarting") : t("decide.call")}
          </Button>
        )
      )}
    </section>
  );
}
