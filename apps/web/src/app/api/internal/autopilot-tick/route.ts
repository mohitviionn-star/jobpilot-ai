import { timingSafeEqual } from "node:crypto";
import { autopilotTick } from "@/lib/autopilot/scheduler";
import { autopilotTickToken } from "@/lib/autopilot/tick-token";

export const dynamic = "force-dynamic";

/**
 * POST /api/internal/autopilot-tick
 * Called every 5 minutes by our own timer (lib/autopilot/timer.ts) with a secret header.
 * Starts the check in the background and answers immediately; autopilotTick() itself
 * makes sure only one check runs at a time.
 */
export async function POST(request: Request) {
  const expected = autopilotTickToken();
  const given = request.headers.get("x-autopilot-token") ?? "";
  const ok = expected.length > 0 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("Not found", { status: 404 }); // look like nothing is here

  void autopilotTick().catch((e) => console.error("[autopilot] tick", e));
  return Response.json({ started: true }, { status: 202 });
}
