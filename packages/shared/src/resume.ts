import { z } from "zod/v4";

/**
 * The structured shape of a resume.
 * The AI parser fills this in from an uploaded PDF/DOCX, and the user can edit it.
 * Every later agent (resume tailor, email writer, ...) reads from this, so it is
 * the user's "single source of truth".
 */

export const ExperienceSchema = z.object({
  title: z.string().describe("Job title, e.g. 'Senior Backend Engineer'"),
  company: z.string(),
  location: z.string().nullable(),
  start_date: z.string().nullable().describe("As written on the resume, e.g. 'Jan 2021'"),
  end_date: z.string().nullable().describe("'Present' if current role"),
  bullets: z.array(z.string()).describe("Achievement/responsibility bullet points, verbatim"),
});

export const EducationSchema = z.object({
  institution: z.string(),
  degree: z.string().nullable(),
  field: z.string().nullable(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  grade: z.string().nullable(),
});

export const ProjectSchema = z.object({
  name: z.string(),
  description: z.string(),
  technologies: z.array(z.string()),
  url: z.string().nullable(),
});

export const ResumeSchema = z.object({
  full_name: z.string(),
  headline: z.string().nullable().describe("One-line professional headline"),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  location: z.string().nullable(),
  links: z.array(z.string()).describe("LinkedIn, GitHub, portfolio URLs"),
  summary: z.string().nullable(),
  total_years_experience: z.number().nullable(),
  skills: z.array(z.string()),
  experience: z.array(ExperienceSchema),
  education: z.array(EducationSchema),
  projects: z.array(ProjectSchema),
  certifications: z.array(z.string()),
  languages: z.array(z.string()),
});

export type Resume = z.infer<typeof ResumeSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;
