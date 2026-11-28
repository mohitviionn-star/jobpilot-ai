export type WorkMode = "remote" | "hybrid" | "onsite" | "unknown";

/** Every job source is converted into this ONE shape ("normalised"), so the rest of the app doesn't care where a job came from. */
export interface NormalizedJob {
  source: "remotive" | "adzuna" | "jsearch" | "himalayas" | "jobicy" | "remoteok";
  externalId: string;
  title: string;
  companyName: string;
  companyDomain: string | null;
  companyLogo: string | null;
  location: string | null;
  country: string | null;
  workMode: WorkMode;
  employmentType: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  /** plain text (HTML stripped) */
  description: string;
  applyUrl: string;
  /** where it was originally posted, e.g. "LinkedIn", "Indeed", "Remotive" */
  publisher: string | null;
  postedAt: Date | null;
}

export interface SearchQuery {
  /** e.g. "Senior Frontend Engineer" */
  role: string;
  /** e.g. "Bengaluru"; empty for remote searches */
  location?: string;
  /** ISO 3166 alpha-2, lower-case, e.g. "in" */
  country: string;
  remoteOnly: boolean;
}

export interface SourceResult {
  source: NormalizedJob["source"];
  jobs: NormalizedJob[];
  error?: string;
}
