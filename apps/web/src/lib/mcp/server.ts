import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod/v4";
import type { SupabaseClient } from "@supabase/supabase-js";
import { launchOutreach, launchPipeline } from "@/lib/agents/launch";
import { runJobSearch, SearchError } from "@/lib/jobs/run-search";

/**
 * JobPilot's MCP server: the app's abilities exposed as TOOLS for AI clients
 * (our in-app Copilot, Claude Code, Claude Desktop…).
 *
 * Built fresh for every request and bound to ONE user, so a tool can only ever touch that user's data.
 * Annotations tell clients what each tool does:
 *   readOnlyHint: true  → only reads (safe to call anytime)
 *   readOnlyHint: false → changes something or costs money (our Copilot asks the user to approve these)
 */

type Json = Record<string, unknown> | unknown[];
const ok = (data: Json) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 1) }] });
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const ACTION = { readOnlyHint: false, destructiveHint: false, openWorldHint: true } as const;

export function buildMcpServer(admin: SupabaseClient, userId: string) {
  const server = new McpServer(
    { name: "jobpilot", title: "JobPilot AI", version: "1.0.0" },
    {
      instructions:
        "JobPilot is the user's job-search assistant. Use list_job_matches to see their matched jobs, get_job_details for one job, " +
        "and run_agent_crew / run_outreach to research a company, tailor the resume and draft emails. Outreach only ever creates Gmail DRAFTS; nothing is sent.",
    },
  );

  // ---------------------------------------------------------------- read tools
  server.registerTool(
    "get_my_profile",
    {
      title: "Get my profile",
      description: "The user's profile, job preferences, top skills, connected accounts and Autopilot settings.",
      annotations: READ,
    },
    async () => {
      const [{ data: profile }, { data: prefs }, { data: resume }, { data: conns }, { data: auto }] = await Promise.all([
        admin.from("profiles").select("full_name, headline, location, timezone, target_roles, seniority, years_experience").eq("id", userId).single(),
        admin.from("preferences").select("work_modes, locations, min_salary, currency, excluded_companies").eq("user_id", userId).maybeSingle(),
        admin.from("resumes").select("parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle(),
        admin.from("connections").select("provider, status").eq("user_id", userId),
        admin.from("autopilot_settings").select("enabled, daily_count, run_hour, run_minute, min_score").eq("user_id", userId).maybeSingle(),
      ]);
      const skills = ((resume?.parsed_json as { skills?: string[] } | null)?.skills ?? []).slice(0, 25);
      return ok({ profile, preferences: prefs, top_skills: skills, connections: conns ?? [], autopilot: auto ?? { enabled: false } });
    },
  );

  server.registerTool(
    "list_job_matches",
    {
      title: "List my job matches",
      description:
        "The user's matched jobs, best score first. Filter by status, minimum score, work mode or a text query (title/company/location). " +
        "Each job shows whether the agent crew already ran on it. Jobs whose score is 'not AI-scored yet' passed the user's filters " +
        "but the AI hasn't read them; the user can score them with the 'Score with AI' button on the Jobs page.",
      inputSchema: {
        status: z.enum(["new", "saved", "applied", "hidden", "in_pipeline", "active"]).optional().describe("'active' = new + saved + in_pipeline (default)"),
        min_score: z.number().int().min(0).max(100).optional(),
        work_mode: z.enum(["remote", "hybrid", "onsite"]).optional(),
        query: z.string().max(100).optional().describe("Words to look for in title, company or location"),
        limit: z.number().int().min(1).max(30).optional().describe("Default 10"),
      },
      annotations: READ,
    },
    async ({ status, min_score, work_mode, query, limit }) => {
      let q = admin
        .from("job_matches")
        .select("job_id, score, verdict, status, applied_at, ai_scored, job:jobs!inner(title, company_name, location, work_mode, apply_url, posted_at)")
        .eq("user_id", userId)
        .order("ai_scored", { ascending: false })
        .order("score", { ascending: false })
        .order("keyword_score", { ascending: false })
        .limit(200);
      q = !status || status === "active" ? q.in("status", ["new", "saved", "in_pipeline"]) : q.eq("status", status);
      if (min_score != null) q = q.gte("score", min_score);
      if (work_mode) q = q.eq("job.work_mode", work_mode);
      const [{ data, error }, { data: pipes }] = await Promise.all([q, admin.from("job_pipelines").select("job_id, status").eq("user_id", userId)]);
      if (error) return fail(`Couldn't load matches: ${error.message}`);
      const needle = query?.toLowerCase().trim();
      const crew = new Map((pipes ?? []).map((p) => [p.job_id, p.status]));
      const rows = (data ?? [])
        .map((m) => {
          const j = m.job as unknown as { title: string; company_name: string; location: string | null; work_mode: string; apply_url: string; posted_at: string | null };
          return { job_id: m.job_id, title: j.title, company: j.company_name, location: j.location, work_mode: j.work_mode, score: m.ai_scored ? m.score : "not AI-scored yet", verdict: m.verdict, status: m.status, applied_at: m.applied_at, agent_crew: crew.get(m.job_id) ?? "not run", apply_url: j.apply_url, posted_at: j.posted_at };
        })
        .filter((r) => !needle || `${r.title} ${r.company} ${r.location ?? ""}`.toLowerCase().includes(needle))
        .slice(0, limit ?? 10);
      return ok({ count: rows.length, jobs: rows });
    },
  );

  server.registerTool(
    "get_job_details",
    {
      title: "Get job details",
      description: "Everything about one matched job: description, match reasons and gaps, company brief, tailored-resume status, contacts found and email drafts.",
      inputSchema: { job_id: z.string().uuid() },
      annotations: READ,
    },
    async ({ job_id }) => {
      const [{ data: match }, { data: pipe }, { data: brief }, { data: variant }, { data: out }, { data: people }, { data: emails }] = await Promise.all([
        admin.from("job_matches").select("score, verdict, reasons, gaps, status, applied_at, job:jobs(title, company_name, location, work_mode, salary_min, salary_max, salary_currency, apply_url, description)").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("job_pipelines").select("status, steps, error").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("company_research").select("brief").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("resume_variants").select("ats_before, ats_after, change_log, pdf_path").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("outreach_runs").select("status, summary, error").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("decision_makers").select("name, title, email, email_status, email_note, linkedin_url, rank").eq("user_id", userId).eq("job_id", job_id).order("rank"),
        admin.from("outreach_emails").select("to_email, subject, status").eq("user_id", userId).eq("job_id", job_id),
      ]);
      if (!match) return fail("That job isn't in the user's matches.");
      const job = match.job as unknown as Record<string, unknown> & { description?: string };
      const b = brief?.brief as { one_liner?: string; recent_news?: unknown; talking_points?: string[]; confidence?: string } | undefined;
      return ok({
        job: { ...job, description: String(job.description ?? "").slice(0, 3000) },
        match: { score: match.score, verdict: match.verdict, reasons: match.reasons, gaps: match.gaps, status: match.status, applied_at: match.applied_at },
        agent_crew: pipe ?? { status: "not run" },
        company_brief: b ? { one_liner: b.one_liner, talking_points: b.talking_points, recent_news: b.recent_news, confidence: b.confidence } : null,
        tailored_resume: variant ? { ats_before: variant.ats_before, ats_after: variant.ats_after, pdf_ready: !!variant.pdf_path, changes: variant.change_log } : null,
        outreach: out ?? { status: "not run" },
        contacts: people ?? [],
        email_drafts: emails ?? [],
      });
    },
  );

  server.registerTool(
    "get_agent_status",
    {
      title: "Check agent progress",
      description: "Progress of the agent crew (research → tailor → PDF) and outreach (people → emails → Gmail drafts) for one job. Use after starting them.",
      inputSchema: { job_id: z.string().uuid() },
      annotations: READ,
    },
    async ({ job_id }) => {
      const [{ data: pipe }, { data: out }] = await Promise.all([
        admin.from("job_pipelines").select("status, steps, error, updated_at").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
        admin.from("outreach_runs").select("status, steps, summary, error, updated_at").eq("user_id", userId).eq("job_id", job_id).maybeSingle(),
      ]);
      return ok({ agent_crew: pipe ?? { status: "not run" }, outreach: out ?? { status: "not run" } });
    },
  );

  server.registerTool(
    "get_last_search",
    {
      title: "Last job search",
      description: "When the user's last job search ran and what it found.",
      annotations: READ,
    },
    async () => {
      const { data } = await admin.from("job_searches").select("status, created_at, finished_at, fetched_count, kept_count, scored_count, error").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      return ok(data ?? { status: "never" });
    },
  );

  // ---------------------------------------------------------------- action tools (Copilot asks for approval)
  server.registerTool(
    "run_job_search",
    {
      title: "Search for new jobs",
      description: "Search all job sources for new jobs and AI-score them (about 1–2 minutes, runs in the background, uses AI credits). Check get_last_search / list_job_matches afterwards.",
      annotations: ACTION,
    },
    async () => {
      const { data: running } = await admin.from("job_searches").select("id").eq("user_id", userId).eq("status", "running").gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString()).limit(1);
      if (running?.length) return fail("A job search is already running. Check get_last_search in a minute.");
      void runJobSearch(admin, userId).catch((e) => {
        if (!(e instanceof SearchError)) console.error("[mcp run_job_search]", e);
      });
      return ok({ started: true, note: "Searching now. New matches appear in about 1–2 minutes." });
    },
  );

  server.registerTool(
    "run_agent_crew",
    {
      title: "Run the agent crew",
      description: "For one job: research the company on the web, tailor the resume honestly and build the PDF (about 1–2 minutes, background, uses AI credits). Check get_agent_status afterwards.",
      inputSchema: { job_id: z.string().uuid(), force: z.boolean().optional().describe("Redo everything from scratch") },
      annotations: ACTION,
    },
    async ({ job_id, force }) => {
      const res = await launchPipeline(admin, userId, job_id, { force });
      return res.ok ? ok({ started: true, note: "Agents are working. Check get_agent_status in about a minute." }) : fail(res.error);
    },
  );

  server.registerTool(
    "run_outreach",
    {
      title: "Find contacts and draft emails",
      description:
        "For one job whose tailored resume is ready: find the right people with CONFIRMED emails, write personal emails and save them as Gmail DRAFTS with the PDF attached (never sent). About 1–3 minutes, background.",
      inputSchema: { job_id: z.string().uuid() },
      annotations: ACTION,
    },
    async ({ job_id }) => {
      const res = await launchOutreach(admin, userId, job_id);
      return res.ok ? ok({ started: true, note: "Outreach is running. Check get_agent_status in a minute or two." }) : fail(res.error);
    },
  );

  server.registerTool(
    "set_job_status",
    {
      title: "Save, hide or mark a job applied",
      description: "Change a matched job's status: saved, hidden, applied (records today's date) or new.",
      inputSchema: { job_id: z.string().uuid(), status: z.enum(["new", "saved", "hidden", "applied"]) },
      annotations: { ...ACTION, openWorldHint: false },
    },
    async ({ job_id, status }) => {
      const { data, error } = await admin.from("job_matches").update({ status }).eq("user_id", userId).eq("job_id", job_id).select("job_id");
      if (error) return fail(`Couldn't update: ${error.message}`);
      if (!data?.length) return fail("That job isn't in the user's matches.");
      return ok({ job_id, status });
    },
  );

  return server;
}
