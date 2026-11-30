"use server";

/** Personal tokens for using JobPilot's MCP server from Claude Code / Claude Desktop. */
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { newPersonalToken } from "@/lib/mcp/auth";
import type { ActionResult } from "@/lib/types";

const MAX_ACTIVE = 5;

export interface McpTokenView {
  id: string;
  name: string;
  token_hint: string;
  last_used_at: string | null;
  created_at: string;
}

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  return { supabase, user };
}

export async function listMcpTokens(): Promise<McpTokenView[]> {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("mcp_tokens").select("id, name, token_hint, last_used_at, created_at").eq("user_id", user.id).is("revoked_at", null).order("created_at", { ascending: false });
  return data ?? [];
}

/** Returns the token ONCE. Only its hash is stored. */
export async function createMcpToken(name: string): Promise<ActionResult<{ token: string; item: McpTokenView }>> {
  const { user } = await requireUser();
  const label = name.trim().slice(0, 60) || "Claude";
  const admin = createAdminClient();
  const { count } = await admin.from("mcp_tokens").select("id", { count: "exact", head: true }).eq("user_id", user.id).is("revoked_at", null);
  if ((count ?? 0) >= MAX_ACTIVE) return { ok: false, error: `You can have up to ${MAX_ACTIVE} active tokens. Revoke one first.` };
  const t = newPersonalToken();
  const { data, error } = await admin
    .from("mcp_tokens")
    .insert({ user_id: user.id, name: label, token_hash: t.hash, token_hint: t.hint })
    .select("id, name, token_hint, last_used_at, created_at")
    .single();
  if (error || !data) return { ok: false, error: "Couldn't create the token. Please try again." };
  revalidatePath("/settings");
  return { ok: true, data: { token: t.token, item: data } };
}

export async function revokeMcpToken(id: string): Promise<ActionResult> {
  const { user } = await requireUser();
  const { error } = await createAdminClient().from("mcp_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id);
  if (error) return { ok: false, error: "Couldn't revoke it. Please try again." };
  revalidatePath("/settings");
  return { ok: true };
}
