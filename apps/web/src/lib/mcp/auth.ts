import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Who is calling the MCP server? Two kinds of Bearer tokens:
 *
 *  1. Personal tokens  "jp_..."   created by the user in Settings, for Claude Code / Claude Desktop.
 *     Only a SHA-256 hash is stored; the token is shown once. Revocable.
 *  2. Internal tokens  "jpi.<userId>.<expiry>.<signature>"  minted by OUR server for the in-app Copilot.
 *     Signed with a key derived from the service-role key, valid for 10 minutes, never stored.
 */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

function signingKey() {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return sha256(`jobpilot-mcp-internal:${base}`);
}

export function newPersonalToken() {
  const token = `jp_${randomBytes(32).toString("base64url")}`;
  return { token, hash: sha256(token), hint: token.slice(-4) };
}

export function mintInternalToken(userId: string, ttlSeconds = 600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", signingKey()).update(`${userId}.${exp}`).digest("base64url");
  return `jpi.${userId}.${exp}.${sig}`;
}

export type McpCaller = { userId: string; kind: "personal" | "internal"; tokenId?: string };

export async function resolveMcpCaller(admin: SupabaseClient, authorization: string | null): Promise<McpCaller | null> {
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token) return null;

  if (token.startsWith("jpi.")) {
    const [, userId, expStr, sig] = token.split(".");
    if (!userId || !expStr || !sig || Number(expStr) < Date.now() / 1000) return null;
    const expected = createHmac("sha256", signingKey()).update(`${userId}.${expStr}`).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b) ? { userId, kind: "internal" } : null;
  }

  if (token.startsWith("jp_")) {
    const { data } = await admin.from("mcp_tokens").select("id, user_id").eq("token_hash", sha256(token)).is("revoked_at", null).maybeSingle();
    if (!data) return null;
    void admin.from("mcp_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", data.id).then(() => undefined);
    return { userId: data.user_id, kind: "personal", tokenId: data.id };
  }
  return null;
}
