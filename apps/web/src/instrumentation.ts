/**
 * Next.js calls register() once when the server starts.
 * We use it to start the Autopilot scheduler, ON by default in production and OFF in local dev
 * (so your laptop doesn't run daily jobs too). Override with AUTOPILOT_SCHEDULER=on|off.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const mode = process.env.AUTOPILOT_SCHEDULER ?? (process.env.NODE_ENV === "production" ? "on" : "off");
  if (mode !== "on") return;
  const { startAutopilotScheduler } = await import("./lib/autopilot/scheduler");
  startAutopilotScheduler();
}
