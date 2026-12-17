import { qrShape } from "@/lib/qr";
import { cn } from "@/lib/utils";

/** The chat link as a QR code for a judge on a laptop: the phone camera opens WhatsApp with the text typed in.
 *  Without a label the code is hidden from screen readers, for when it sits inside the link it repeats. */
export function ChatQr({ href, label, className }: { href: string; label?: string; className?: string }) {
  const { size, path } = qrShape(href);
  return (
    <svg
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="chat-qr"
      data-href={href}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={cn("block aspect-square shrink-0 rounded-sm bg-background text-foreground", className)}
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}
