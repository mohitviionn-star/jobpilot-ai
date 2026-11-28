import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/**
 * One shared client for the whole server. Reads ANTHROPIC_API_KEY from the environment.
 * "server-only" makes the build fail if this file is ever imported into browser code,
 * so the API key can never leak to users.
 */
export const anthropic = new Anthropic();

export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
