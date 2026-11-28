import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import mammoth from "mammoth";
import { ResumeSchema, type Resume } from "@jobpilot/shared";
import { anthropic, CLAUDE_MODEL } from "./anthropic";

export const RESUME_MIME_TYPES = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

const SYSTEM_PROMPT = `You extract structured data from resumes for JobPilot, a job-search assistant.

Rules:
- Copy facts exactly as written. Never invent, embellish or infer achievements, employers, dates or skills that are not on the resume.
- Keep bullet points verbatim (fix only obvious line-break artifacts).
- Use null for anything not present. Use empty arrays for missing lists.
- "skills": a de-duplicated list of concrete skills, tools and technologies mentioned anywhere in the resume.
- "total_years_experience": estimate from the work history dates only if they are clear; otherwise null.
- "headline": the resume's own title line if it has one; otherwise a short neutral one built strictly from the most recent role, e.g. "Senior Backend Engineer".
- List experience most recent first.`;

export class ResumeParseError extends Error {}

/**
 * Sends a resume (PDF or DOCX) to Claude and returns structured data matching ResumeSchema.
 * - PDF: sent as a document block; Claude reads the layout and text directly.
 * - DOCX: Claude can't read Word files, so we extract the text first with mammoth.
 */
export async function parseResume(file: Buffer, mimeType: string): Promise<Resume> {
  const content: Anthropic.ContentBlockParam[] = [];

  if (mimeType === RESUME_MIME_TYPES.pdf) {
    content.push({
      type: "document",
      source: { type: "base64", media_type: "application/pdf", data: file.toString("base64") },
    });
  } else if (mimeType === RESUME_MIME_TYPES.docx) {
    const { value: text } = await mammoth.extractRawText({ buffer: file });
    if (!text.trim()) throw new ResumeParseError("That Word file looks empty.");
    content.push({ type: "text", text: `<resume>\n${text}\n</resume>` });
  } else {
    throw new ResumeParseError("Only PDF and DOCX files are supported.");
  }

  content.push({ type: "text", text: "Extract this resume into the required structure." });

  const response = await anthropic.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    // Extraction is a simple task: low effort = faster and cheaper, same quality here
    output_config: { effort: "low", format: zodOutputFormat(ResumeSchema) },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new ResumeParseError("The AI couldn't process this file. Please try a different version of your resume.");
  }
  if (response.stop_reason === "max_tokens") {
    throw new ResumeParseError("This resume is unusually long. Please upload a shorter version (max ~6 pages).");
  }
  if (!response.parsed_output) {
    throw new ResumeParseError("We couldn't read structured data from this resume. Please try again.");
  }
  return response.parsed_output;
}
