import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ConnectorError,
  getAccessToken,
  gmailCreateDraft,
  hunterDomainSearch,
  hunterFindEmail,
  hunterVerifyEmail,
  loadCredentials,
  markConnection,
  type ApiKeyCredentials,
} from "@jobpilot/connectors";
import { OUTREACH_STEPS, type CompanyBrief, type OutreachStep, type Resume, type StepState } from "@jobpilot/shared";
import { domainOf, extractEmails, findPeopleOnWeb, isCompanySite, isConfirmed, isGenericInbox, pageShowsEmail, rankPeople, type PersonCandidate } from "./people-finder";
import { writeOutreachEmail } from "./email-writer";

/**
 * Outreach agents for ONE job (after Phase 4 produced the brief + tailored PDF):
 *   1. find_people   evidence-based contacts (posting → company site → Hunter-verified), AI picks the best 3
 *   2. write_emails  one personal email per CONFIRMED contact, reviewed by code
 *   3. gmail_drafts  saved as Gmail drafts with the tailored PDF attached (never sent)
 * Contacts without a confirmed email are shown, but never get a draft.
 */

type Steps = Partial<Record<OutreachStep, StepState>>;
const MAX_DRAFTS = 3;
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();

export async function runOutreach(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean } = {}) {
  const now = () => new Date().toISOString();
  let steps: Steps = Object.fromEntries(OUTREACH_STEPS.map((s) => [s, { status: "pending" }]));
  const summary: Record<string, unknown> = { hunter_calls: 0, notes: [] as string[] };
  const note = (s: string) => (summary.notes as string[]).push(s);

  const save = async (patch: Record<string, unknown>) => {
    await admin.from("outreach_runs").update(patch).eq("user_id", userId).eq("job_id", jobId);
  };
  const setStep = async (step: OutreachStep, state: StepState) => {
    steps = { ...steps, [step]: { ...steps[step], ...state } };
    await save({ steps, current_step: step, status: "running", summary });
  };

  try {
    await save({ status: "running", steps, error: null, summary });

    const [{ data: job }, { data: research }, { data: variantRow }, { data: masterRow }] = await Promise.all([
      admin.from("jobs").select("id, title, company_name, company_domain, location, description, apply_url").eq("id", jobId).single(),
      admin.from("company_research").select("brief").eq("user_id", userId).eq("job_id", jobId).maybeSingle(),
      admin.from("resume_variants").select("variant_json, pdf_path").eq("user_id", userId).eq("job_id", jobId).maybeSingle(),
      admin.from("resumes").select("parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle(),
    ]);
    if (!job) throw new Error("Job not found");
    if (!variantRow?.pdf_path) throw new Error("Run the AI agents first (research + tailored resume PDF).");
    const brief = (research?.brief as CompanyBrief) ?? null;
    const variant = variantRow.variant_json as Resume;
    const master = masterRow?.parsed_json as Resume | null;
    const candidateName = master?.full_name || variant.full_name;
    const known = domainOf(brief?.website) ?? domainOf(job.company_domain);
    let domain: string | null = isCompanySite(known) ? known : null; // found by web research below if unknown

    if (opts.force) {
      // Drafts already in Gmail stay there; we only reset JobPilot's records
      await admin.from("decision_makers").delete().eq("user_id", userId).eq("job_id", jobId);
    }

    // ---- Hunter is OPTIONAL: if it fails in any way we switch it off for this run and carry on ----
    // (job-posting + company-site emails still work; the Connectors card shows what happened)
    const hunter = await loadCredentials<ApiKeyCredentials>(admin, userId, "hunter").catch(() => null);
    let hunterKey: string | null = null;
    if (hunter && (hunter.status === "expired" || hunter.status === "revoked")) note("Hunter needs reconnecting (Connectors page), so it was skipped this time.");
    else if (hunter) hunterKey = hunter.credentials.api_key;
    let hunterWorked = false;
    const hunterFailed = async (err: unknown) => {
      hunterKey = null; // no more Hunter calls in this run
      const msg = err instanceof Error ? err.message : "unknown error";
      if (err instanceof ConnectorError && err.needsReconnect) {
        await markConnection(admin, userId, "hunter", "expired", msg).catch(() => undefined);
        note("Hunter key no longer works, so it's marked “Reconnect needed” on Connectors. Continued without Hunter.");
      } else if (err instanceof ConnectorError && /limit|credits/i.test(msg)) {
        await markConnection(admin, userId, "hunter", "error", msg).catch(() => undefined);
        note(`${msg} Continued without Hunter.`);
      } else {
        note(`Hunter was unavailable (${msg}). Continued without it.`);
      }
    };
    const hunterCall = async <T,>(fn: (key: string) => Promise<T>): Promise<T | null> => {
      if (!hunterKey) return null;
      try {
        summary.hunter_calls = (summary.hunter_calls as number) + 1;
        const r = await fn(hunterKey);
        hunterWorked = true;
        return r;
      } catch (err) {
        await hunterFailed(err);
        return null;
      }
    };

    // ------------------------------------------------------------ 1. find_people
    const { count: existingContacts } = await admin.from("decision_makers").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("job_id", jobId);
    if (existingContacts) {
      await setStep("find_people", { status: "done", finished_at: now() });
    } else {
      await setStep("find_people", { status: "running", started_at: now() });
      const named: PersonCandidate[] = [];
      const generic: PersonCandidate[] = [];
      const findNamed = (name: string) => named.find((p) => norm(p.name) === norm(name));

      // Rank 1: emails printed in the job posting itself
      for (const email of extractEmails(`${job.description ?? ""} ${job.apply_url ?? ""}`)) {
        generic.push({
          source: "job_posting",
          name: `${job.company_name} hiring team`,
          title: isGenericInbox(email) ? "Hiring inbox" : "Contact listed in the job posting",
          linkedin_url: null,
          evidence_url: job.apply_url,
          email,
          email_status: "published",
          email_note: "Printed in the job posting",
          is_generic: true,
        });
      }

      // Web research: real people + emails published on the company's own site
      const web = await findPeopleOnWeb({ company: job.company_name, domain, jobTitle: job.title, location: job.location, context: brief?.one_liner ?? job.description ?? "" });
      summary.web_people = web.people.length;
      if (!domain) {
        const found = domainOf(web.company_website);
        if (isCompanySite(found)) {
          domain = found;
          note(`Found the company website: ${found}`);
          // remember it, so the brief (and future runs) know it too
          if (brief) await admin.from("company_research").update({ brief: { ...brief, website: `https://${found}` } }).eq("user_id", userId).eq("job_id", jobId);
        } else {
          note("Couldn't identify the company's own website, so Hunter and company-site checks were skipped.");
        }
      }
      if (!web.people.length) note("Web research found no named people at this company.");
      for (const p of web.people) {
        if (!p.name.trim() || findNamed(p.name)) continue;
        named.push({ source: "web_research", name: p.name.trim(), title: p.title, linkedin_url: p.linkedin_url, evidence_url: p.evidence_url, email: null, email_status: "none", email_note: null, is_generic: false });
      }
      for (const e of web.published_emails) {
        const email = e.email.trim().toLowerCase();
        // Rank 2 check, done by CODE: company's own domain, and the page really shows this address
        if (!domain || !email.endsWith(`@${domain}`) && !email.split("@")[1]?.endsWith(`.${domain}`)) continue;
        if (generic.some((g) => g.email === email) || named.some((n) => n.email === email)) continue;
        if (!(await pageShowsEmail(e.source_url, email, domain))) {
          note(`Skipped ${email}: could not confirm it on ${e.source_url}`);
          continue;
        }
        const proof = { email, email_status: "published" as const, email_note: `Published on ${new URL(e.source_url).hostname}`, evidence_url: e.source_url };
        const person = e.person_name ? findNamed(e.person_name) : undefined;
        if (person) Object.assign(person, proof);
        else if (e.person_name && !isGenericInbox(email)) named.push({ source: "company_contact", name: e.person_name, title: e.purpose, linkedin_url: null, is_generic: false, ...proof });
        else generic.push({ source: "company_contact", name: `${job.company_name} ${e.purpose}`.trim(), title: e.purpose, linkedin_url: null, is_generic: true, ...proof });
      }

      // Hunter: people listed publicly for this domain (1 credit), with Hunter's own verification status
      const d = domain;
      if (hunterKey && d) {
        for (const h of (await hunterCall((key) => hunterDomainSearch(key, d))) ?? []) {
          const name = [h.first_name, h.last_name].filter(Boolean).join(" ");
          const status = h.status === "valid" ? "verified" : "unverified";
          const existing = findNamed(name);
          if (existing) {
            if (!isConfirmed(existing)) Object.assign(existing, { email: h.email, email_status: status, email_note: status === "verified" ? "Verified by Hunter" : "Found by Hunter, not yet verified" });
            existing.title ??= h.position;
            existing.linkedin_url ??= h.linkedin;
          } else {
            named.push({ source: "hunter", name, title: h.position, linkedin_url: h.linkedin, evidence_url: h.source_url, email: h.email, email_status: status, email_note: status === "verified" ? "Verified by Hunter" : "Found by Hunter, not yet verified", is_generic: false });
          }
        }
      } else if (!hunter) note("Hunter not connected: named people can only be emailed if their address is published.");

      // AI picks the best 3 named people for THIS role
      const top = named.length ? await rankPeople(named, job, brief, 3) : [];

      // Confirm the picked people's emails with Hunter (find, then verify). Never guess.
      if (d) {
        for (const p of top) {
          if (!hunterKey) break; // not connected, or switched off after a failure
          if (isConfirmed(p)) continue;
          if (!p.email) {
            const parts = p.name.split(/\s+/);
            if (parts.length < 2) continue;
            const found = await hunterCall((key) => hunterFindEmail(key, d, parts[0], parts[parts.length - 1]));
            if (!found) {
              if (hunterKey) p.email_note = "Hunter has no email for this person";
              continue;
            }
            p.email = found.email;
            p.evidence_url ??= found.source_url;
            if (found.status === "valid") {
              Object.assign(p, { email_status: "verified", email_note: "Verified by Hunter" });
              continue;
            }
          }
          const email = p.email;
          const status = await hunterCall((key) => hunterVerifyEmail(key, email));
          if (status === "valid") Object.assign(p, { email_status: "verified", email_note: "Verified by Hunter" });
          else if (status === "accept_all") Object.assign(p, { email_status: "likely", email_note: "Company mail server accepts any address, so it can't be confirmed. No draft." });
          else Object.assign(p, { email_status: "unverified", email_note: status ? `Hunter could not verify (${status}). No draft.` : "Not verified (Hunter unavailable). No draft." });
        }
      }
      // Hunter worked again after an earlier credits/error problem: show it as healthy on the card
      if (hunterWorked && hunter?.status === "error") await markConnection(admin, userId, "hunter", "connected", null).catch(() => undefined);

      const genericConfirmed = generic.filter((g, i, all) => all.findIndex((x) => x.email === g.email) === i).slice(0, 2);
      const rows = [
        ...top.map((p) => ({ ...p })),
        ...genericConfirmed.map((g, i) => ({ ...g, rank: top.length + i + 1, reasoning: g.source === "job_posting" ? "The job posting asks candidates to email this address" : "Hiring inbox published by the company" })),
      ];
      if (rows.length) {
        const { error } = await admin.from("decision_makers").insert(
          rows.map((r) => ({
            user_id: userId,
            job_id: jobId,
            source: r.source,
            name: r.name,
            title: r.title,
            linkedin_url: r.linkedin_url,
            email: r.email,
            email_status: r.email ? r.email_status : "none",
            email_note: r.email_note,
            evidence_url: r.evidence_url,
            is_generic: r.is_generic,
            rank: r.rank,
            reasoning: r.reasoning,
          })),
        );
        if (error) throw new Error(`Could not save contacts: ${error.message}`);
      }
      await setStep("find_people", { status: "done", finished_at: now() });
    }

    const { data: contacts } = await admin
      .from("decision_makers")
      .select("id, name, title, email, email_status, is_generic, rank")
      .eq("user_id", userId)
      .eq("job_id", jobId)
      .order("rank");
    const confirmed = (contacts ?? []).filter(isConfirmed);
    // prefer named people; one shared inbox is enough
    const chosen = [...confirmed.filter((c) => !c.is_generic), ...confirmed.filter((c) => c.is_generic).slice(0, 1)].slice(0, MAX_DRAFTS);
    summary.contacts = contacts?.length ?? 0;
    summary.confirmed = confirmed.length;

    if (!chosen.length) {
      for (const s of ["write_emails", "gmail_drafts"] as const) steps = { ...steps, [s]: { status: "done", finished_at: now() } };
      note("No confirmed email found, so no drafts were made. Use the Apply link or reach out on LinkedIn.");
      await save({ status: "done", current_step: null, steps, summary });
      return;
    }

    // ------------------------------------------------------------ 2. write_emails
    await setStep("write_emails", { status: "running", started_at: now() });
    const { data: already } = await admin.from("outreach_emails").select("decision_maker_id").eq("user_id", userId).eq("job_id", jobId);
    const done = new Set((already ?? []).map((r) => r.decision_maker_id));
    for (const c of chosen) {
      if (done.has(c.id)) continue;
      const written = await writeOutreachEmail({
        candidate: variant, // the tailored resume: the same facts as the attached PDF
        candidateName,
        job: { title: job.title, company_name: job.company_name, description: job.description ?? "" },
        brief,
        person: { name: c.name, title: c.title, generic: c.is_generic },
      });
      const { error } = await admin.from("outreach_emails").insert({
        user_id: userId,
        job_id: jobId,
        decision_maker_id: c.id,
        to_email: c.email,
        subject: written.subject,
        body_html: written.bodyHtml,
        body_text: written.bodyText,
        review_notes: written.reviewNotes,
        status: "written",
      });
      if (error) throw new Error(`Could not save email: ${error.message}`);
    }
    await setStep("write_emails", { status: "done", finished_at: now() });

    // ------------------------------------------------------------ 3. gmail_drafts
    await setStep("gmail_drafts", { status: "running", started_at: now() });
    const { accessToken } = await getAccessToken(admin, userId, "gmail");
    const { data: file, error: dlErr } = await admin.storage.from("tailored-resumes").download(variantRow.pdf_path);
    if (dlErr || !file) throw new Error(`Could not load the tailored PDF: ${dlErr?.message ?? "missing"}`);
    const pdf = Buffer.from(await file.arrayBuffer());
    const filename = `${candidateName} - Resume - ${job.company_name}.pdf`.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ");

    const { data: pending } = await admin
      .from("outreach_emails")
      .select("id, to_email, subject, body_html, body_text")
      .eq("user_id", userId)
      .eq("job_id", jobId)
      .eq("status", "written")
      .is("gmail_draft_id", null);
    let drafted = 0;
    for (const e of pending ?? []) {
      if (!e.to_email) continue;
      const d = await gmailCreateDraft(accessToken, {
        to: e.to_email,
        subject: e.subject,
        html: e.body_html,
        text: e.body_text,
        attachments: [{ filename, contentType: "application/pdf", content: pdf }],
      });
      await admin
        .from("outreach_emails")
        .update({ status: "drafted", gmail_draft_id: d.draftId, gmail_message_id: d.messageId, gmail_thread_id: d.threadId, drafted_at: now() })
        .eq("id", e.id);
      drafted++;
    }
    summary.drafts = drafted;
    await admin.from("contacted_companies").upsert({ user_id: userId, company_key: domain ?? norm(job.company_name), last_contacted_at: now() }, { onConflict: "user_id,company_key" });
    await setStep("gmail_drafts", { status: "done", finished_at: now() });
    await save({ status: "done", current_step: null, steps, summary });
  } catch (err) {
    const message = err instanceof ConnectorError || err instanceof Error ? err.message : "Outreach failed";
    console.error("[outreach]", jobId, err);
    const running = OUTREACH_STEPS.find((s) => steps[s]?.status === "running");
    if (running) steps = { ...steps, [running]: { ...steps[running], status: "failed", error: message, finished_at: now() } };
    await save({ status: "failed", error: message, steps, summary });
  }
}
