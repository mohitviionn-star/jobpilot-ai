/**
 * Country knowledge used to decide whether a REMOTE job is open to the user.
 * Everything here is driven by the user's own country (derived from their profile),
 * never hard-coded to one country.
 */

export interface CountryInfo {
  code: string; // ISO alpha-2 lower-case
  name: string; // for APIs that want a country name (Himalayas)
  jobicyGeo: string; // Jobicy "geo" filter slug
  /** words that, if present in a remote job's location text, mean the user CAN apply */
  eligibleTokens: string[];
}

const C = (code: string, name: string, jobicyGeo: string, tokens: string[]): CountryInfo => ({
  code,
  name,
  jobicyGeo,
  eligibleTokens: [name.toLowerCase(), ...tokens],
});

export const COUNTRIES: Record<string, CountryInfo> = {
  in: C("in", "India", "india", ["apac", "asia", "asia pacific", "asia-pacific", "south asia", "ist", "gmt+5:30", "utc+5:30"]),
  us: C("us", "United States", "usa", ["usa", "us", "u.s.", "americas", "north america", "us timezones"]),
  gb: C("gb", "United Kingdom", "uk", ["uk", "u.k.", "britain", "europe", "emea", "gmt"]),
  ca: C("ca", "Canada", "canada", ["americas", "north america"]),
  au: C("au", "Australia", "australia", ["apac", "asia pacific", "oceania", "anz"]),
  sg: C("sg", "Singapore", "singapore", ["apac", "asia", "asia pacific", "southeast asia", "sea"]),
  de: C("de", "Germany", "germany", ["europe", "emea", "eu", "cet", "dach"]),
  nl: C("nl", "Netherlands", "netherlands", ["europe", "emea", "eu", "cet"]),
  fr: C("fr", "France", "france", ["europe", "emea", "eu", "cet"]),
  ae: C("ae", "United Arab Emirates", "uae", ["uae", "middle east", "mena", "emea", "gulf"]),
};

export function countryInfo(code: string): CountryInfo {
  return COUNTRIES[code] ?? C(code, code.toUpperCase(), "", []);
}

/** Region words that indicate a restriction (if none of the user's tokens also appear). */
const RESTRICTION_WORDS = [
  "usa", "us only", "united states", "u.s.", "canada", "north america", "americas", "latam", "latin america", "south america",
  "mexico", "brazil", "europe", "emea", "eu ", "uk", "united kingdom", "germany", "france", "spain", "netherlands", "poland",
  "portugal", "ireland", "australia", "new zealand", "anz", "apac", "asia", "india", "philippines", "singapore", "japan",
  "africa", "middle east", "mena", "uae", "israel", "us timezones", "est", "pst", "cet",
];

const GLOBAL_WORDS = ["worldwide", "anywhere", "global", "remote, global", "any location", "international"];

/**
 * true  = the user can probably apply (worldwide, or their country/region is listed, or no restriction stated)
 * false = the posting names other regions only (e.g. "USA only" for a user in India)
 */
export function remoteOpenTo(locationText: string | null | undefined, country: CountryInfo): boolean {
  const t = ` ${(locationText ?? "").toLowerCase()} `;
  if (!t.trim() || t.trim() === "remote") return true;
  if (GLOBAL_WORDS.some((w) => t.includes(w))) return true;
  if (country.eligibleTokens.some((w) => new RegExp(`[^a-z]${w.replace(/[.+]/g, "\\$&")}[^a-z]`).test(t))) return true;
  const restricted = RESTRICTION_WORDS.some((w) => new RegExp(`[^a-z]${w.trim().replace(/[.+]/g, "\\$&")}[^a-z]`).test(t));
  return !restricted; // unknown wording -> keep (the AI judges eligibility)
}
