// Runs once when the server starts. Starts the SLA timer (D-N09) wired to the Kipps sender; its first tick fires any ladder step
// that came due while the server was down. Off in the edge runtime, and when NOD_SLA=off (a laptop without a data folder).
// A desk that cannot open its data file logs the reason and leaves the public pages up.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NOD_SLA === "off") return;
  try {
    const { nodContext } = await import("./src/kipps/desk");
    nodContext();
  } catch (e) {
    console.error("nod: the SLA timer did not start:", e instanceof Error ? e.message : e);
  }
}
