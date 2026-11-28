import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runJobSearch, SearchError, type SearchEvent } from "@/lib/jobs/run-search";

export const dynamic = "force-dynamic";
export type { SearchEvent };

/**
 * POST /api/jobs/search
 * Runs the job search (lib/jobs/run-search.ts) for the logged-in user and streams progress
 * as NDJSON (one JSON object per line), so the page can animate it live.
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: SearchEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runJobSearch(createAdminClient(), user.id, send);
      } catch (err) {
        if (err instanceof SearchError) send({ type: "error", message: err.message });
        else {
          console.error("[jobs/search]", err);
          send({ type: "error", message: "Search failed. Please try again in a minute." });
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", // tell Nginx not to buffer, so progress arrives live
    },
  });
}
