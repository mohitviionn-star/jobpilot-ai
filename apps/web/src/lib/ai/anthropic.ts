import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * One shared client for the whole server. Reads ANTHROPIC_API_KEY from the environment.
 * "server-only" makes the build fail if this file is ever imported into browser code,
 * so the API key can never leak to users.
 */
export const anthropic = new Anthropic();

/** Best model: everything a recruiter reads (tailored resume, emails) and the company research behind it. */
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";

/**
 * Cheaper models for behind-the-scenes steps (no quality loss where it matters).
 * Each can be switched back to the best model from .env without a code change.
 */
export const MODELS = {
  /** comparison / selection work: finding people on the web, ranking them, structuring research */
  fast: process.env.CLAUDE_MODEL_FAST || "claude-sonnet-5-5",
  /** pure copy-into-a-structure work (no new thinking) */
  extract: process.env.CLAUDE_MODEL_EXTRACT || "claude-haiku-5-5",
  /** job scoring: stays on the best model until a side-by-side test shows the cheaper one agrees */
  score: process.env.CLAUDE_MODEL_SCORE || CLAUDE_MODEL,
} as const;
