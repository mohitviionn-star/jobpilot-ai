import "server-only";
import type { SearchQuery } from "@jobpilot/jobs";

/** Map the user's salary currency / location to a country code for job APIs. */
export function guessCountry(currency: string | null, location: string | null): string {
  const byCurrency: Record<string, string> = { INR: "in", USD: "us", GBP: "gb", EUR: "de", SGD: "sg", CAD: "ca", AUD: "au", NZD: "nz", CHF: "ch" };
  const loc = (location ?? "").toLowerCase();
  if (/india|bengaluru|bangalore|mumbai|pune|delhi|hyderabad|chennai|noida|gurgaon|gurugram|kolkata|ahmedabad/.test(loc)) return "in";
  if (/united states|usa|\bus\b|new york|san francisco|seattle|austin/.test(loc)) return "us";
  if (/united kingdom|\buk\b|london|manchester/.test(loc)) return "gb";
  if (/singapore/.test(loc)) return "sg";
  if (/canada|toronto|vancouver/.test(loc)) return "ca";
  if (/australia|sydney|melbourne/.test(loc)) return "au";
  return (currency && byCurrency[currency]) || "in";
}

export interface SearchPlan {
  remotive: SearchQuery[];
  adzuna: SearchQuery[];
  jsearch: SearchQuery[];
}

/**
 * Decide which requests to make. Free tiers are small, so we keep it to a handful:
 * up to 3 roles; JSearch (≈200/month) gets at most 2 requests per search.
 */
export function buildSearchPlan(opts: {
  roles: string[];
  workModes: string[];
  locations: string[];
  country: string;
  enabled: (source: string) => boolean;
  adzunaReady: boolean;
  jsearchReady: boolean;
}): SearchPlan {
  const roles = opts.roles.slice(0, 3);
  const wantsRemote = opts.workModes.includes("remote");
  const wantsLocal = opts.workModes.includes("hybrid") || opts.workModes.includes("onsite");
  const primaryLocation = opts.locations[0];

  const plan: SearchPlan = { remotive: [], adzuna: [], jsearch: [] };

  if (wantsRemote && opts.enabled("remote_boards")) {
    plan.remotive = roles.map((role) => ({ role, country: opts.country, remoteOnly: true }));
  }

  if (opts.adzunaReady && opts.enabled("adzuna")) {
    plan.adzuna = roles.map((role) => ({
      role,
      country: opts.country,
      location: wantsLocal ? primaryLocation : undefined,
      remoteOnly: wantsRemote && !wantsLocal,
    }));
  }

  const jsearchOn = ["google_jobs", "linkedin_jobs", "indeed", "naukri"].some(opts.enabled);
  if (opts.jsearchReady && jsearchOn) {
    plan.jsearch = roles.slice(0, 2).map((role) => ({
      role,
      country: opts.country,
      location: wantsLocal ? primaryLocation : undefined,
      remoteOnly: wantsRemote && !wantsLocal,
    }));
  }
  return plan;
}

/** Respect the LinkedIn / Indeed / Naukri toggles for JSearch results (matched by publisher). */
export function publisherAllowed(publisher: string | null, enabled: (s: string) => boolean): boolean {
  const p = (publisher ?? "").toLowerCase();
  if (p.includes("linkedin")) return enabled("linkedin_jobs");
  if (p.includes("indeed")) return enabled("indeed");
  if (p.includes("naukri")) return enabled("naukri");
  return enabled("google_jobs");
}
