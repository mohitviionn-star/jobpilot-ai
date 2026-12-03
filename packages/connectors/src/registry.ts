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
    permissions: ["Search people at target companies (free, no credits)", "Reveal work emails of the people picked for a job (about 1 credit each, max 3 per job)"],
    usedIn: "Phase 5: only emails Apollo marks “verified” get a draft",
    docsUrl: "https://app.apollo.io/#/settings/integrations/api",
  },
  {
    id: "hunter",
    name: "Hunter.io",
    tagline: "Find and VERIFY the emails of real people at a company",
    kind: "api_key",
    permissions: ["Look up publicly listed work emails for a company", "Verify a mailbox exists before any draft (uses your Hunter credits)"],
    usedIn: "Phase 5: only emails Hunter marks “valid” get a draft",
    docsUrl: "https://hunter.io/api-keys",
  },
];

export const JOB_SOURCES = [
  { id: "remote_boards", name: "Remote job boards", note: "Remotive: worldwide remote roles (free, always on)" },
  { id: "adzuna", name: "Adzuna", note: "Large aggregator, strong in India (needs free Adzuna key)" },
  { id: "linkedin_jobs", name: "LinkedIn Jobs", note: "LinkedIn listings via JSearch (needs free JSearch key)" },
  { id: "indeed", name: "Indeed", note: "Indeed listings via JSearch" },
  { id: "naukri", name: "Naukri.com", note: "Naukri listings via JSearch, where Google indexes them" },
  { id: "google_jobs", name: "Other boards (Google for Jobs)", note: "Glassdoor, company sites & more via JSearch" },
  { id: "company_boards", name: "Company career pages", note: "Greenhouse, Lever, Ashby: coming in a later phase" },
] as const;

export type JobSourceId = (typeof JOB_SOURCES)[number]["id"];

export function isProviderId(value: string): value is ProviderId {
  return CONNECTORS.some((c) => c.id === value);
}
