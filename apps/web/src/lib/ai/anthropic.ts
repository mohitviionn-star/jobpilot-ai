import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTOPILOT_DEFAULTS, type AiQuality } from "@jobpilot/shared";

/**
 * One shared client for the whole server. Reads ANTHROPIC_API_KEY from the environment.
 * "server-only" makes the build fail if this file is ever imported into browser code,
 * so the API key can never leak to users.
 */
export const anthropic = new Anthropic();

const HAIKU = "claude-haiku-5-5";

/**
 * "Best" quality: Opus for everything a recruiter reads (resume, emails, research),
 * cheaper models for behind-the-scenes steps. Each model can be changed from .env without a code change.
 */
const BEST_BASE = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const BEST = {
  /** tailored resume, emails, company research, resume parsing, Copilot */
  best: BEST_BASE,
  /** comparison / selection work: finding people on the web, ranking them, structuring research */
  fast: process.env.CLAUDE_MODEL_FAST || "claude-sonnet-5-5",
  /** pure copy-into-a-structure work (no new thinking) */
  extract: process.env.CLAUDE_MODEL_EXTRACT || HAIKU,
  /** job scoring */
  score: process.env.CLAUDE_MODEL_SCORE || BEST_BASE,
};

/** "Economy" quality: Haiku for every step (about 40x cheaper per token than Opus). */
const ECONOMY_MODEL = process.env.CLAUDE_MODEL_ECONOMY || HAIKU;
const ECONOMY: typeof BEST = { best: ECONOMY_MODEL, fast: ECONOMY_MODEL, extract: ECONOMY_MODEL, score: ECONOMY_MODEL };

/** Server lock: CLAUDE_BEST_ALLOWED=false forces Economy for everyone, whatever they picked. */
export const BEST_ALLOWED = process.env.CLAUDE_BEST_ALLOWED !== "false";

/** The quality the user picked, after the server lock. */
export const effectiveQuality = (picked: AiQuality | null | undefined): AiQuality =>
  BEST_ALLOWED && (picked ?? AUTOPILOT_DEFAULTS.ai_quality) === "best" ? "best" : "economy";

// The current user's quality, carried through everything an entry point (pipeline, outreach, scoring...) runs.
const current = new AsyncLocalStorage<AiQuality>();

/** Models for the current user's quality. Outside an entry point: Economy (the cheap, safe default). */
export const models = () => (current.getStore() === "best" ? BEST : ECONOMY);

/** Run `fn` with this user's quality setting (Best / Economy). Nested calls keep the outer setting. */
export async function withUserAi<T>(admin: SupabaseClient, userId: string, fn: () => Promise<T>): Promise<T> {
  if (current.getStore()) return fn();
  const { data } = await admin.from("autopilot_settings").select("ai_quality").eq("user_id", userId).maybeSingle();
  return current.run(effectiveQuality(data?.ai_quality as AiQuality | undefined), fn);
}

/**
 * Web search / fetch tools for a model. The newest versions (they filter results with code first) work on
 * Opus and Sonnet only; Haiku gets the basic versions, which work the same way for us.
 */
export function webTools(model: string, use: { search: number; fetch: number }): Anthropic.ToolUnion[] {
  const basic = /haiku/i.test(model);
  const tools: Anthropic.ToolUnion[] = [
    basic ? { type: "web_search_20250305", name: "web_search", max_uses: use.search } : { type: "web_search_20260209", name: "web_search", max_uses: use.search },
  ];
  if (use.fetch > 0) {
    tools.push(basic ? { type: "web_fetch_20250910", name: "web_fetch", max_uses: use.fetch } : { type: "web_fetch_20260209", name: "web_fetch", max_uses: use.fetch });
  }
  return tools;
}
