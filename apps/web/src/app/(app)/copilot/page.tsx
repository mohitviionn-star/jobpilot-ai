import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { toChatItems } from "@/lib/copilot/engine";
import { CopilotView } from "@/components/copilot/copilot-view";

export const metadata: Metadata = { title: "AI Copilot" };

export default async function CopilotPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: threads } = await supabase.from("copilot_threads").select("id, title, updated_at").eq("user_id", user!.id).order("updated_at", { ascending: false }).limit(20);
  let items: ReturnType<typeof toChatItems> = [];
  let pending = false;
  const current = t && threads?.some((x) => x.id === t) ? t : null;
  if (current) {
    const [{ data: rows }, { data: thread }] = await Promise.all([
      supabase.from("copilot_messages").select("role, content").eq("thread_id", current).order("id"),
      supabase.from("copilot_threads").select("pending").eq("id", current).single(),
    ]);
    items = toChatItems(rows ?? [], thread?.pending ?? null);
    pending = !!thread?.pending;
  }
  return <CopilotView key={current ?? "new"} threads={threads ?? []} threadId={current} initialItems={items} initialPending={pending} />;
}
