import type { ReactNode } from "react";

/** One settings group: the name and where it lives on the left, the values on the right. No card; a rule between groups. */
export function Group({ id, title, lead, files, children }: { id: string; title: string; lead: string; files: string[]; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-6 border-t border-foreground pt-6 pb-section lg:grid-cols-12 lg:gap-8">
      <div className="lg:col-span-4">
        <h2 id={id} className="text-xl font-bold text-balance">{title}</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">{lead}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {files.map((f) => (
            <li key={f}>
              <code className="inline-block rounded-md bg-secondary px-2 py-1 font-mono text-xs break-all">{f}</code>
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 lg:col-span-8">{children}</div>
    </section>
  );
}

/** Field names the agent must collect, shown as they appear in the API. */
export function Fields({ names }: { names: string[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {names.map((n) => (
        <code key={n} className="rounded border px-1.5 py-0.5 font-mono text-xs break-all">{n}</code>
      ))}
    </span>
  );
}

/** P0 is the only priority drawn in the accent: it is the one that skips the queue. */
export function Priority({ level }: { level: string }) {
  const urgent = level === "P0";
  return (
    <span
      className={`inline-flex min-w-10 justify-center rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${urgent ? "bg-primary text-primary-foreground" : "border"}`}
    >
      {level}
    </span>
  );
}

/** A label and its value on one line, the value in tabular figures. */
export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b py-3">
      <dt className="min-w-0 text-muted-foreground">{label}</dt>
      <dd className="ml-auto min-w-0 text-right font-mono font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
