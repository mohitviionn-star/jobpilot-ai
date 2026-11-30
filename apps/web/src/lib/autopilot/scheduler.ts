import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimRun, runAutopilot } from "./run";
import { localNow } from "./time";

/**
 * A tiny in-process scheduler (no Redis/queue needed at our size):
 * every 5 minutes, for each user with Autopilot ON, if it's past their run hour (in THEIR timezone)
 * and today's run hasn't happened, run it. Users are processed one after another.
 *
 * Safe against duplicates: the database's unique (user_id, run_date) row is the lock,
 * so even two servers (e.g. localhost + live, same database) can't run the same day twice.
 */

const TICK_MS = 5 * 60 * 1000;
const STALE_MS = 45 * 60 * 1000; // a "running" run untouched this long died with a server restart

declare global {
  var __jobpilotAutopilot: { timer: NodeJS.Timeout | null; busy: boolean } | undefined;
}

export async function autopilotTick() {
  const state = (globalThis.__jobpilotAutopilot ??= { timer: null, busy: false });
  if (state.busy) return; // previous tick is still working through users
  state.busy = true;
  try {
    const admin = createAdminClient();

    // runs left "running" by a restart can never finish: mark them failed so tomorrow works normally
    await admin
      .from("autopilot_runs")
      .update({ status: "failed", error: "Interrupted (server restarted). It will run again tomorrow, or press Run now.", finished_at: new Date().toISOString() })
      .eq("status", "running")
      .lt("updated_at", new Date(Date.now() - STALE_MS).toISOString());

    const { data: settings } = await admin.from("autopilot_settings").select("user_id, run_hour, run_minute").eq("enabled", true);
    if (!settings?.length) return;
    const { data: profiles } = await admin.from("profiles").select("id, timezone").in("id", settings.map((s) => s.user_id));

    for (const s of settings) {
      const { date, hour, minute } = localNow(profiles?.find((p) => p.id === s.user_id)?.timezone);
      if (hour * 60 + minute < s.run_hour * 60 + (s.run_minute ?? 0)) continue; // not time yet (in THEIR timezone)
      const runId = await claimRun(admin, s.user_id, date, "schedule");
      if (!runId) continue; // already ran today
      console.log(`[autopilot] running for ${s.user_id} (${date})`);
      await runAutopilot(admin, s.user_id, runId);
    }
  } catch (err) {
    console.error("[autopilot] tick failed", err);
  } finally {
    state.busy = false;
  }
}

// The 5-minute TIMER lives in lib/autopilot/timer.ts (started from instrumentation). It calls
// /api/internal/autopilot-tick, which runs autopilotTick() inside a normal route handler.
export { TICK_MS };
