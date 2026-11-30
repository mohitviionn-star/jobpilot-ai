import { z } from "zod/v4";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runCopilotTurn, type CopilotEvent } from "@/lib/copilot/engine";

export const dynamic = "force-dynamic";

const Body = z.object({
  threadId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(4000).optional(),
  decision: z.enum(["approve", "reject"]).optional(),
});

/**
 * POST /api/copilot: one Copilot turn, streamed as NDJSON (one JSON event per line)
 * so the chat shows tool cards and text as they happen.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const parsed = Body.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success || (!parsed.data.message && !parsed.data.decision)) return new Response("Bad request", { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: CopilotEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await runCopilotTurn(createAdminClient(), user.id, parsed.data, send);
      } catch (err) {
        console.error("[copilot]", err);
        send({ type: "error", message: err instanceof Error && err.message.length < 120 ? err.message : "Copilot hit a problem. Please try again." });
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
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
