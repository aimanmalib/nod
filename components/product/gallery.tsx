"use client";

import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { demo, scenarioById } from "@/lib/config";
import { idle, reduce, type RunState } from "@/lib/machine";
import { useT } from "@/components/kit/providers";
import { CountUp } from "@/components/kit/count-up";
import { BrowserFrame, PhoneFrame } from "@/components/kit/device";
import { Segmented } from "@/components/kit/segmented";
import { Stamp } from "@/components/kit/stamp";
import { Stepper } from "@/components/kit/stepper";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BoardPanel, GuestScreen, ManagerScreen } from "@/components/product/screens";

const SWATCHES = ["bg-background", "bg-foreground", "bg-primary", "bg-accent", "bg-secondary", "bg-border"];
const SIZES = ["text-7xl", "text-3xl", "text-xl", "text-lg", "text-base", "text-sm", "text-xs"];

/** /dev: every component in every state, on one page. Look here before building a new screen. */
export function Gallery() {
  const { t } = useT();
  const [choice, setChoice] = useState(demo.scenarios[0].id);
  const [total, setTotal] = useState(demo.board.closedBefore);
  const manager = scenarioById("manager");
  const silent = scenarioById("silent");
  const steps = manager.steps.map((id) => ({ id, ms: demo.steps[id].ms, label: t(`steps.${id}.label`), detail: t(`steps.${id}.detail`) }));
  const at = (step: number): RunState => ({ ...idle, phase: "running", step, runId: 1 });
  const end = (id: string): RunState => reduce(idle, { type: "finish" }, scenarioById(id));
  const declined: RunState = { ...end("manager"), decision: "declined" };

  return (
    <div className="mt-10 flex flex-col gap-section">
      <Block title={t("dev.tokens")}>
        <div className="flex flex-wrap gap-3">
          {SWATCHES.map((name) => (
            <div key={name} className="text-xs">
              <div className={`size-16 rounded-lg border border-input ${name}`} />
              <code className="mt-1 block font-mono">{name.slice(3)}</code>
            </div>
          ))}
        </div>
        <div className="mt-6 flex flex-col gap-2">
          {SIZES.map((name) => (
            <p key={name} className={`${name} truncate font-semibold`}>
              {name} {t("stamp.approved")}
            </p>
          ))}
        </div>
      </Block>

      <Block title={t("dev.buttons")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg">{t("hero.primary")}</Button>
          <Button>{t("stage.play")}</Button>
          <Button variant="outline">{t("stage.next")}</Button>
          <Button variant="secondary">{t("manager.decline")}</Button>
          <Button variant="ghost">{t("stage.reset")}</Button>
          <Button disabled>{t("stage.play")}</Button>
          <Badge>{t("status.approved")}</Badge>
          <Badge variant="secondary">{t("status.auto")}</Badge>
          <Badge variant="outline">{t("status.waiting")}</Badge>
        </div>
      </Block>

      <Block title={t("dev.fields")}>
        <div className="grid max-w-form gap-6">
          <div>
            <Label htmlFor="dev-ok">{t("dev.field")}</Label>
            <Input id="dev-ok" placeholder={t("dev.fieldHint")} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="dev-bad">{t("dev.field")}</Label>
            <Input id="dev-bad" aria-invalid aria-describedby="dev-bad-note" className="mt-2" />
            <p id="dev-bad-note" className="mt-2 text-sm font-semibold">{t("dev.fieldError")}</p>
          </div>
          <Segmented
            legend={t("stage.ending")}
            name="dev-ending"
            value={choice}
            onChange={setChoice}
            options={[
              { value: "manager", label: t("stage.storyManager") },
              { value: "auto", label: t("stage.storyAuto") },
              { value: "silent", label: t("stage.storySilent") },
            ]}
          />
        </div>
      </Block>

      <Block title={t("dev.stepper")}>
        <div className="flex flex-col gap-8">
          <Stepper steps={steps} active={-1} />
          <Stepper steps={steps} active={2} />
          <Stepper steps={steps} active={3} failed />
          <Stepper steps={steps} active={steps.length} />
          <Stepper steps={steps} active={1} layout="list" className="max-w-form" />
        </div>
      </Block>

      <Block title={t("dev.stamp")}>
        <div className="flex flex-wrap items-center gap-8">
          <Stamp>{t("stamp.approved")}</Stamp>
          <Stamp tone="ink">{t("stamp.declined")}</Stamp>
          <Stamp tone="ink">{t("stamp.open")}</Stamp>
          <CountUp value={total} format={(v) => String(Math.round(v))} className="font-mono text-3xl font-semibold" />
          <Button variant="outline" onClick={() => setTotal((v) => v + 1)}>
            {t("dev.bump")}
          </Button>
        </div>
      </Block>

      <Block title={t("dev.frames")}>
        <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
          <PhoneFrame label="guest: idle"><GuestScreen run={idle} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="guest: waiting"><GuestScreen run={at(2)} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="guest: approved"><GuestScreen run={end("manager")} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="guest: still open"><GuestScreen run={end("silent")} scenario={silent} /></PhoneFrame>
          <PhoneFrame label="manager: quiet"><ManagerScreen run={idle} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="manager: decide"><ManagerScreen run={at(3)} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="manager: declined"><ManagerScreen run={declined} scenario={manager} /></PhoneFrame>
          <PhoneFrame label="manager: nobody answers"><ManagerScreen run={end("silent")} scenario={silent} /></PhoneFrame>
        </div>
        <BrowserFrame label="board" address="/board" className="mt-10">
          <BoardPanel run={end("silent")} scenario={silent} />
        </BrowserFrame>
      </Block>

      <Block title={t("dev.toasts")}>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={() => toast.success(t("try.approved"))}>
            {t("dev.toastOk")}
          </Button>
          <Button variant="outline" onClick={() => toast.error(t("try.open"))}>
            {t("dev.toastFail")}
          </Button>
        </div>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-foreground pt-6">
      <h2 className="mb-6 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
