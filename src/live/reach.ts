// Which of the agent's API functions has Kipps ever delivered to this server? Read from `function_calls` up to a time (a
// diagnostic call made after a live attempt is left out). A function on the live agent with no row at all has never reached
// the server: the reason lies before our route (the function's URL or method as saved in the Kipps dashboard), because a wrong
// path secret still reaches the route and is logged (D55). Names only: no number, body or URL is read or kept.

export type ReachRow = { fn: string; at: string; status: number; sender?: string };
export type FunctionReach = { fn: string; calls: number; first_at: string | null; last_at: string | null; statuses: number[] };
export type Reach = {
  functions: FunctionReach[];
  reached: string[];
  never_reached: string[];
  /** Last call that carried a guest or manager number: only a Kipps chat sends one; probes and smoke tests carry none. */
  last_chat_call: { fn: string; at: string; status: number } | null;
};

type Reader = { prepare(sql: string): { all(...args: (string | number)[]): unknown[] } };

/** Every function call recorded before `until` (ISO time), oldest first. */
export function reachRows(db: Reader, until: string): ReachRow[] {
  return db.prepare("SELECT fn, at, status, sender FROM function_calls WHERE at < ? ORDER BY at, id").all(until) as ReachRow[];
}

/** One line per expected function, in the order given; rows for names not expected are ignored. */
export function functionReach(expected: string[], rows: ReachRow[]): Reach {
  const functions = expected.map((fn) => {
    const mine = rows.filter((r) => r.fn === fn);
    return {
      fn,
      calls: mine.length,
      first_at: mine[0]?.at ?? null,
      last_at: mine.at(-1)?.at ?? null,
      statuses: [...new Set(mine.map((r) => r.status))].sort((x, y) => x - y),
    };
  });
  const chat = rows.filter((r) => expected.includes(r.fn) && r.sender !== undefined && r.sender !== "none").at(-1);
  return {
    functions,
    last_chat_call: chat ? { fn: chat.fn, at: chat.at, status: chat.status } : null,
    reached: functions.filter((f) => f.calls > 0).map((f) => f.fn),
    never_reached: functions.filter((f) => f.calls === 0).map((f) => f.fn),
  };
}
