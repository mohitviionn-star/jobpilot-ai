import type { ProviderId } from "./types";

/** Display + capability info for each connector. The Connectors page is generated from this. */
export interface ConnectorDefinition {
  id: ProviderId;
  name: string;
  tagline: string;
  kind: "oauth" | "api_key";
  /** What JobPilot will do with it, in plain words (shown before connecting) */
  permissions: string[];
  usedIn: string;
  docsUrl: string;
}

export const CONNECTORS: ConnectorDefinition[] = [
  {
    id: "gmail",
    name: "Gmail",
    tagline: "Save personalised outreach emails as drafts in your inbox",
    kind: "oauth",
    permissions: ["See your email address and name", "Create drafts (we never send. You review and hit Send)"],
    usedIn: "Phase 5: daily outreach drafts with your tailored resume attached",
    docsUrl: "https://myaccount.google.com/permissions",
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    tagline: "Write and publish posts in your own voice",
    kind: "oauth",
    permissions: ["See your name, photo and email", "Publish posts you approve"],
    usedIn: "Phase 2: AI Post Studio",
    docsUrl: "https://www.linkedin.com/mypreferences/d/data-sharing-for-permitted-services",
  },
  {
    id: "apollo",
    name: "Apollo.io",
    tagline: "Find hiring decision makers and their verified emails",
    kind: "api_key",
    permissions: ["Search people at target companies", "Reveal emails (uses your Apollo credits)"],
    usedIn: "Phase 5: finding the 3 decision makers for each job",
    docsUrl: "https://app.apollo.io/#/settings/integrations/api",
  },
];

export const JOB_SOURCES = [
  { id: "linkedin_jobs", name: "LinkedIn Jobs", note: "via job-listing APIs" },
  { id: "indeed", name: "Indeed", note: "via job-listing APIs" },
  { id: "naukri", name: "Naukri.com", note: "via job-listing APIs, where available" },
  { id: "google_jobs", name: "Google for Jobs", note: "covers many job boards at once" },
  { id: "company_boards", name: "Company career pages", note: "Greenhouse, Lever, Ashby: freshest, straight from employers" },
] as const;

export type JobSourceId = (typeof JOB_SOURCES)[number]["id"];

export function isProviderId(value: string): value is ProviderId {
  return CONNECTORS.some((c) => c.id === value);
}
