import { createHash } from "node:crypto";
import type { WorkMode } from "./types";

/** Turn job-board HTML into readable plain text (also removes anything script-like). */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|ul|ol|tr)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();
}

/** Guess remote / hybrid / onsite from the posting text when the source doesn't say. */
export function detectWorkMode(...texts: (string | null | undefined)[]): WorkMode {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (/\bhybrid\b/.test(t)) return "hybrid";
  if (/\b(fully remote|100% remote|remote[- ]first|work from home|wfh|remote)\b/.test(t)) return "remote";
  if (/\b(on-?site|in[- ]office|work from office|wfo)\b/.test(t)) return "onsite";
  return "unknown";
}

function simplify(s: string | null | undefined) {
  return (s ?? "")
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llc|gmbh|corp|corporation|technologies|technology|solutions)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Same job posted on two boards -> same hash -> stored once. */
export function dedupeHash(company: string, title: string, location: string | null) {
  const city = simplify(location).split(" ")[0] ?? "";
  return createHash("sha1").update(`${simplify(company)}|${simplify(title)}|${city}`).digest("hex");
}

export function domainFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function toDate(value: string | number | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const d = typeof value === "number" ? new Date(value * 1000) : new Date(/Z|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function toNumber(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
