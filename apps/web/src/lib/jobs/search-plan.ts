import "server-only";
import type { SearchQuery } from "@jobpilot/jobs";

/**
 * Builds the list of API requests for ONE search, entirely from the user's own profile:
 *  - their work modes, in THEIR priority order (e.g. remote > hybrid, or onsite > hybrid…)
 *  - their cities (for hybrid/onsite), their country, their target roles
 * Nothing here is specific to one user.
 */

/** Map the user's salary currency / location to a country code for job APIs. */
export function guessCountry(currency: string | null, location: string | null): string {
  const byCurrency: Record<string, string> = { INR: "in", USD: "us", GBP: "gb", EUR: "de", SGD: "sg", CAD: "ca", AUD: "au", NZD: "nz", CHF: "ch", AED: "ae" };
  const loc = (location ?? "").toLowerCase();
  if (/india|bengaluru|bangalore|mumbai|pune|delhi|hyderabad|chennai|noida|gurgaon|gurugram|kolkata|ahmedabad|indore|jaipur|kochi|chandigarh/.test(loc)) return "in";
  if (/united states|usa|\bus\b|new york|san francisco|seattle|austin|boston|chicago/.test(loc)) return "us";
  if (/united kingdom|\buk\b|london|manchester/.test(loc)) return "gb";
  if (/singapore/.test(loc)) return "sg";
  if (/canada|toronto|vancouver/.test(loc)) return "ca";
  if (/australia|sydney|melbourne/.test(loc)) return "au";
  if (/dubai|abu dhabi|uae/.test(loc)) return "ae";
  return (currency && byCurrency[currency]) || "in";
}

/** A "mode group": remote, or local (hybrid and/or onsite share a city-based search). */
interface ModeGroup {
  kind: "remote" | "local";
  rank: number; // 0 = the user's top priority
}

/** Turn the user's ranked work modes into search groups (hybrid + onsite merge into one city search). */
export function modeGroups(rankedModes: string[]): ModeGroup[] {
  const groups: ModeGroup[] = [];
  rankedModes.forEach((mode, rank) => {
    const kind = mode === "remote" ? "remote" : "local";
    if (!groups.some((g) => g.kind === kind)) groups.push({ kind, rank });
  });
  return groups;
}

/** Rotate the user's roles so successive searches cover all of them, not just the first few. */
export function rotateRoles(roles: string[], searchIndex: number, take: number): string[] {
  if (roles.length <= take) return roles;
  const start = searchIndex % roles.length;
  return Array.from({ length: take }, (_, i) => roles[(start + i) % roles.length]);
}

/**
 * Spread a limited budget of requests across (role × mode group) by the user's priority:
 * first one request for EACH mode group in rank order (so every wanted mode is searched),
 * then extra requests go to the top-ranked group.
 */
function allocate(roles: string[], groups: ModeGroup[], budget: number): { role: string; group: ModeGroup }[] {
  const picks: { role: string; group: ModeGroup }[] = [];
  const seen = new Set<string>();
  const add = (role: string, group: ModeGroup) => {
    const key = `${role}|${group.kind}`;
    if (picks.length < budget && !seen.has(key)) {
      seen.add(key);
      picks.push({ role, group });
    }
  };
  for (const g of groups) add(roles[0], g); // one per mode, in the user's order
  for (const g of groups) for (const r of roles) add(r, g); // then fill, top-ranked mode first
  return picks;
}

export interface SearchPlan {
  /** roles searched this time (rotated) and the user's full list, for honest messaging */
  roles: string[];
  allRoles: string[];
  remotive: SearchQuery[];
  himalayas: SearchQuery[];
  jobicy: SearchQuery[];
  remoteok: SearchQuery[];
  adzuna: SearchQuery[];
  jsearch: SearchQuery[];
}

export const PLAN_SOURCES = ["remotive", "himalayas", "jobicy", "remoteok", "adzuna", "jsearch"] as const;

export function buildSearchPlan(opts: {
  roles: string[];
  workModes: string[]; // ranked by the user
  locations: string[]; // the user's cities for hybrid/onsite
  country: string;
  searchIndex: number; // how many searches the user has run before (for rotation)
  enabled: (source: string) => boolean;
  adzunaReady: boolean;
  jsearchReady: boolean;
}): SearchPlan {
  const roles = rotateRoles(opts.roles, opts.searchIndex, 3);
  const groups = modeGroups(opts.workModes);
  const wantsRemote = groups.some((g) => g.kind === "remote");
  // rotate the user's cities too, so each of them gets searched over time
  const city = opts.locations.length ? opts.locations[opts.searchIndex % opts.locations.length] : undefined;

  const toQuery = (role: string, g: ModeGroup): SearchQuery =>
    g.kind === "remote"
      ? { role, country: opts.country, remoteOnly: true }
      : { role, country: opts.country, location: city, remoteOnly: false };

  const plan: SearchPlan = { roles, allRoles: opts.roles, remotive: [], himalayas: [], jobicy: [], remoteok: [], adzuna: [], jsearch: [] };

  // Free remote boards: only when the user actually wants remote work
  if (wantsRemote && opts.enabled("remote_boards")) {
    plan.remotive = roles.map((role) => ({ role, country: opts.country, remoteOnly: true }));
    plan.himalayas = roles.slice(0, 2).map((role) => ({ role, country: opts.country, remoteOnly: true }));
    plan.jobicy = roles.slice(0, 1).map((role) => ({ role, country: opts.country, remoteOnly: true }));
    plan.remoteok = roles.slice(0, 1).map((role) => ({ role, country: opts.country, remoteOnly: true }));
  }

  // Paid-quota sources: spend their small budgets across the user's modes, in the user's order
  if (opts.adzunaReady && opts.enabled("adzuna")) {
    plan.adzuna = allocate(roles, groups, 3).map(({ role, group }) => toQuery(role, group));
  }
  const jsearchOn = ["google_jobs", "linkedin_jobs", "indeed", "naukri"].some(opts.enabled);
  if (opts.jsearchReady && jsearchOn) {
    plan.jsearch = allocate(roles, groups, 2).map(({ role, group }) => toQuery(role, group));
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
