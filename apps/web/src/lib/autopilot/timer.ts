import { autopilotTickToken } from "./tick-token";

/**
 * The Autopilot clock. Started once from instrumentation.ts.
 *
 * It deliberately does NOT import the agents: code loaded from instrumentation is bundled differently,
 * and the PDF library (react-pdf) can't find its font files there. Instead, every 5 minutes it calls our
 * own internal route on this same server, which runs Autopilot like any normal request (PDFs work there).
 */

const TICK_MS = 5 * 60 * 1000;

declare global {
  var __jobpilotAutopilotTimer: NodeJS.Timeout | undefined;
}

async function knock() {
  const port = process.env.PORT ?? "3000";
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/internal/autopilot-tick`, {
      method: "POST",
      headers: { "x-autopilot-token": autopilotTickToken() },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) console.error("[autopilot] tick returned", res.status);
  } catch (err) {
    console.error("[autopilot] tick request failed", err instanceof Error ? err.message : err);
  }
}

export function startAutopilotTimer() {
  if (globalThis.__jobpilotAutopilotTimer) return; // already started (dev hot reload)
  if (!autopilotTickToken()) return console.error("[autopilot] not started: SUPABASE_SERVICE_ROLE_KEY is missing");
  console.log("[autopilot] scheduler started (checks every 5 min)");
  setTimeout(() => void knock(), 60_000); // first check shortly after boot
  globalThis.__jobpilotAutopilotTimer = setInterval(() => void knock(), TICK_MS);
}
