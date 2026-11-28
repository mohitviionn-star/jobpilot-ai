/**
 * Next.js calls register() once when the server starts.
 * We use it to start the Autopilot scheduler: ON by default in production, OFF in local dev
 * (so your laptop doesn't run daily jobs too). Override with AUTOPILOT_SCHEDULER=on|off.
 *
 * This file is compiled for BOTH the Node and the Edge runtime. The import must sit inside
 * `if (process.env.NEXT_RUNTIME === "nodejs")` so the compiler can drop it from the Edge build
 * (the scheduler uses Node-only modules like crypto).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { maybeStartAutopilot } = await import("./instrumentation-node");
    maybeStartAutopilot();
  }
}
