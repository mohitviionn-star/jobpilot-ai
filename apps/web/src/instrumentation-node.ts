import { startAutopilotScheduler } from "./lib/autopilot/scheduler";

/** Node-only startup work (imported from instrumentation.ts). */
export function maybeStartAutopilot() {
  const mode = process.env.AUTOPILOT_SCHEDULER ?? (process.env.NODE_ENV === "production" ? "on" : "off");
  if (mode === "on") startAutopilotScheduler();
}
