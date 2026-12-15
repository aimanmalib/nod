/** "21:14:00" plus elapsed seconds, as a wall-clock string. */
export function clockAfter(startsAt: string, elapsedSeconds: number): string {
  const [h, m, s] = startsAt.split(":").map(Number);
  const total = h * 3600 + m * 60 + s + Math.round(elapsedSeconds);
  const part = (n: number) => String(n).padStart(2, "0");
  return `${part(Math.floor(total / 3600) % 24)}:${part(Math.floor(total / 60) % 60)}:${part(total % 60)}`;
}

/** The same, to the minute. */
export const minuteAfter = (startsAt: string, elapsedSeconds: number) => clockAfter(startsAt, elapsedSeconds).slice(0, 5);
