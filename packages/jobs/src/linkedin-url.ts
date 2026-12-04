import { COUNTRIES } from "./regions";

/**
 * Turns a LinkedIn job-search URL (copied from the address bar after setting filters) into
 * filters we can run through JSearch (which collects LinkedIn listings via Google for Jobs).
 * We never fetch LinkedIn itself: we only READ the filters written in the URL.
 *
 * LinkedIn URL parameters (as of 2026):
 *   keywords=frontend developer   location=India
 *   f_WT  work type   1 = on-site, 2 = remote, 3 = hybrid   (comma-separated)
 *   f_TPR time posted r86400 = 24h, r604800 = week, r2592000 = month (seconds)
 *   f_E   experience  1 internship, 2 entry, 3 associate, 4 mid-senior, 5 director, 6 executive
 *   f_JT  job type    F full-time, P part-time, C contract, T temporary, I internship, V volunteer
 */

export type LinkedInWorkMode = "remote" | "hybrid" | "onsite";
export type DatePosted = "today" | "3days" | "week" | "month" | "all";

export interface LinkedInFilters {
  keywords: string;
  location: string | null;
  /** ISO country code if the location names a known country (else null = use the user's country) */
  country: string | null;
  workModes: LinkedInWorkMode[]; // empty = any
  datePosted: DatePosted;
  experience: string[]; // readable labels
  jobTypes: string[]; // readable labels
  /** JSearch API values */
  jsearch: { employmentTypes: string[]; jobRequirements: string[] };
}

export class LinkedInUrlError extends Error {}

const WT: Record<string, LinkedInWorkMode> = { "1": "onsite", "2": "remote", "3": "hybrid" };
const EXP: Record<string, string> = { "1": "Internship", "2": "Entry level", "3": "Associate", "4": "Mid-Senior level", "5": "Director", "6": "Executive" };
const JT: Record<string, { label: string; jsearch?: string }> = {
  F: { label: "Full-time", jsearch: "FULLTIME" },
  P: { label: "Part-time", jsearch: "PARTTIME" },
  C: { label: "Contract", jsearch: "CONTRACTOR" },
  T: { label: "Temporary" },
  I: { label: "Internship", jsearch: "INTERN" },
  V: { label: "Volunteer" },
};

const list = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

function datePostedFrom(tpr: string | null): DatePosted {
  const secs = Number((tpr ?? "").replace(/^r/, ""));
  if (!secs) return "month"; // LinkedIn "any time": we still prefer fresh jobs
  const days = secs / 86400;
  return days <= 1 ? "today" : days <= 3 ? "3days" : days <= 7 ? "week" : "month";
}

function countryFrom(location: string | null): string | null {
  if (!location) return null;
  const l = location.toLowerCase();
  for (const c of Object.values(COUNTRIES)) {
    if (l.includes(c.name.toLowerCase())) return c.code;
  }
  if (/\b(usa|u\.s\.)\b/.test(l)) return "us";
  if (/\buk\b/.test(l)) return "gb";
  return null;
}

export function parseLinkedInSearchUrl(raw: string): LinkedInFilters {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new LinkedInUrlError("That isn't a link. Copy the full address from your browser's address bar.");
  }
  const host = url.hostname.toLowerCase();
  if (!(host === "linkedin.com" || host.endsWith(".linkedin.com"))) throw new LinkedInUrlError("Please paste a LinkedIn link (linkedin.com/jobs/search/…).");
  if (!url.pathname.startsWith("/jobs")) throw new LinkedInUrlError("Please paste a LinkedIn job search link (linkedin.com/jobs/search/…).");

  const p = url.searchParams;
  const keywords = (p.get("keywords") ?? "").trim();
  if (!keywords) {
    throw new LinkedInUrlError(
      "This link has no search words. On LinkedIn Jobs, type a job title in the search box, press Enter, set your filters, then copy the address bar.",
    );
  }
  const locRaw = (p.get("location") ?? "").trim();
  const location = locRaw && !/^(worldwide|anywhere)$/i.test(locRaw) ? locRaw : null;

  const workModes = [...new Set(list(p.get("f_WT")).map((v) => WT[v]).filter(Boolean))];
  const expCodes = list(p.get("f_E"));
  const jtCodes = list(p.get("f_JT"));

  // experience → JSearch's coarse buckets, only when the choice is unambiguous
  const junior = expCodes.some((c) => c === "1" || c === "2");
  const senior = expCodes.some((c) => Number(c) >= 4);
  const jobRequirements = junior && !senior ? ["under_3_years_experience", "no_experience"] : senior && !junior ? ["more_than_3_years_experience"] : [];

  return {
    keywords,
    location,
    country: countryFrom(location),
    workModes,
    datePosted: datePostedFrom(p.get("f_TPR")),
    experience: expCodes.map((c) => EXP[c]).filter(Boolean),
    jobTypes: jtCodes.map((c) => JT[c]?.label).filter((x): x is string => !!x),
    jsearch: {
      employmentTypes: jtCodes.map((c) => JT[c]?.jsearch).filter((x): x is string => !!x),
      jobRequirements,
    },
  };
}

/**
 * The user's own corrections to a saved search (LinkedIn's newer AI search often leaves
 * Remote / location out of the URL, so they can be set by hand).
 */
export function editLinkedInFilters(f: LinkedInFilters, edit: { workModes: LinkedInWorkMode[]; location: string | null }): LinkedInFilters {
  const allowed: LinkedInWorkMode[] = ["remote", "hybrid", "onsite"];
  const location = edit.location?.trim().slice(0, 100) || null;
  return {
    ...f,
    workModes: [...new Set(edit.workModes.filter((m) => allowed.includes(m)))],
    location,
    country: countryFrom(location),
  };
}

/** A short human summary, e.g. "Frontend Developer · India · Remote, Hybrid · last 24h · Mid-Senior level". */
export function describeLinkedInFilters(f: LinkedInFilters) {
  const when = { today: "last 24h", "3days": "last 3 days", week: "last week", month: "last month", all: "any time" }[f.datePosted];
  const modes = f.workModes.map((m) => (m === "onsite" ? "On-site" : m[0].toUpperCase() + m.slice(1))).join(", ");
  return [f.keywords, f.location, modes, when, f.experience.join(", "), f.jobTypes.join(", ")].filter(Boolean).join(" · ");
}
