import type { ReactNode } from "react";
import { cn } from "cn";

/** CSS-only device frames (no vendor artwork). The product goes inside, as real components. */
export function PhoneFrame({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <figure className={cn("w-full max-w-70", className)}>
      <div className="rounded-frame bg-frame p-1.5 shadow-frame @container sm:p-2">
        <div className="relative aspect-[9/18] overflow-hidden rounded-screen bg-background @3xs:aspect-[9/16]">
          <div aria-hidden="true" className="absolute top-2 left-1/2 h-4 w-1/4 -translate-x-1/2 rounded-full bg-frame" />
          <div className="flex h-full flex-col px-3 pt-9 pb-3 @3xs:px-4 @3xs:pt-10 @3xs:pb-4">{children}</div>
        </div>
      </div>
      {label && <figcaption className="mt-3 text-center text-sm font-medium text-muted-foreground">{label}</figcaption>}
    </figure>
  );
}

export function BrowserFrame({
  label,
  address,
  children,
  className,
}: {
  label: string;
  address: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn("w-full min-w-0", className)}>
      <div className="overflow-hidden rounded-xl border border-foreground bg-background shadow-frame">
        <div className="flex items-center gap-3 border-b border-foreground bg-secondary px-4 py-2.5">
          <span aria-hidden="true" className="flex gap-1.5">
            <i className="size-2.5 rounded-full bg-foreground" />
            <i className="size-2.5 rounded-full border border-foreground" />
            <i className="size-2.5 rounded-full border border-foreground" />
          </span>
          <span className="min-w-0 truncate rounded-full bg-background px-3 py-0.5 font-mono text-xs">{address}</span>
        </div>
        <div className="@container p-4 sm:p-5">{children}</div>
      </div>
      <figcaption className="mt-3 text-center text-sm font-medium text-muted-foreground">{label}</figcaption>
    </figure>
  );
}
