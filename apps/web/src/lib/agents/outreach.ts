import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  apolloPeopleSearch,
  apolloRevealEmails,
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
import { OUTREACH_STEPS, type CompanyBrief, type OutreachStep, type Resume, type StepState, type WebPeople } from "@jobpilot/shared";
import { domainOf, extractEmails, findPeopleOnWeb, isCompanySite, isConfirmed, isGenericInbox, pageShowsEmail, rankPeople, type PersonCandidate } from "./people-finder";
import { writeOutreachEmail } from "./email-writer";
import { withUserAi } from "@/lib/ai/anthropic";

/**
 * Outreach agents for ONE job (after Phase 4 produced the brief + tailored PDF):
 *   1. find_people   evidence-based contacts (posting → company site → Apollo / Hunter verified), AI picks the best 3
 *   2. write_emails  one personal email per CONFIRMED contact, reviewed by code
 *   3. gmail_drafts  saved as Gmail drafts with the tailored PDF attached (never sent)
 * Contacts without a confirmed email are shown, but never get a draft.
 */

type Steps = Partial<Record<OutreachStep, StepState>>;
const MAX_DRAFTS = 3;
export const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, "").replace(/\s+/g, " ").trim();

// ------------------------------------------------------------ cooldown helpers (user settings, defaults 30 / 14 days)
export async function cooldownSettings(admin: SupabaseClient, userId: string) {
  const { data } = await admin.from("autopilot_settings").select("person_cooldown_days, company_cooldown_days").eq("user_id", userId).maybeSingle();
  return { personDays: data?.person_cooldown_days ?? 30, companyDays: data?.company_cooldown_days ?? 14 };
}
async function personCooldown(admin: SupabaseClient, userId: string) {
  return { days: (await cooldownSettings(admin, userId)).personDays };
}
/** email → most recent draft time, for emails drafted within the last `days` days */
async function recentlyContacted(admin: SupabaseClient, userId: string, emails: string[], days: number) {
  const out = new Map<string, string>();
  if (!emails.length || days <= 0) return out;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const { data } = await admin
    .from("contact_log")
    .select("email, drafted_at")
    .eq("user_id", userId)
    .in("email", emails.map((e) => e.toLowerCase()))
    .gte("drafted_at", since)
    .order("drafted_at", { ascending: false });
  for (const r of data ?? []) if (!out.has(r.email)) out.set(r.email, r.drafted_at);
  return out;
}
/** Last time this company was contacted about a DIFFERENT job (null = never). */
export async function lastCompanyContact(admin: SupabaseClient, userId: string, companyKey: string, exceptJobId?: string) {
  const { data } = await admin
    .from("contact_log")
    .select("drafted_at, job_id")
    .eq("user_id", userId)
    .eq("company_key", companyKey)
    .order("drafted_at", { ascending: false })
    .limit(20);
  // filtered in code, so rows whose job was deleted (job_id null) still count
  return data?.find((r) => r.job_id !== exceptJobId)?.drafted_at ?? null;
}

// ------------------------------------------------------------ shared by the full run and the per-contact button
type JobRow = { title: string; company_name: string; description: string | null };
type WriteCtx = { job: JobRow; brief: CompanyBrief | null; variant: Resume; candidateName: string };
type Attachment = { filename: string; contentType: string; content: Buffer };

/** AI writes one email (checked by code) and stores it as "written". */
async function writeAndStore(admin: SupabaseClient, userId: string, jobId: string, ctx: WriteCtx, c: { id: string; name: string; title: string | null; email: string | null; is_generic: boolean }) {
  const written = await writeOutreachEmail({
    candidate: ctx.variant, // the tailored resume: the same facts as the attached PDF
    candidateName: ctx.candidateName,
    job: { title: ctx.job.title, company_name: ctx.job.company_name, description: ctx.job.description ?? "" },
    brief: ctx.brief,
    person: { name: c.name, title: c.title, generic: c.is_generic },
  });
  const { data, error } = await admin
    .from("outreach_emails")
    .insert({
      user_id: userId,
      job_id: jobId,
      decision_maker_id: c.id,
      to_email: c.email,
      subject: written.subject,
      body_html: written.bodyHtml,
      body_text: written.bodyText,
      review_notes: written.reviewNotes,
      status: "written",
    })
    .select("id, decision_maker_id, to_email, subject, body_html, body_text")
    .single();
  if (error) throw new Error(`Could not save email: ${error.message}`);
  return data;
}

async function loadAttachment(admin: SupabaseClient, pdfPath: string, candidateName: string, company: string): Promise<Attachment> {
  const { data: file, error } = await admin.storage.from("tailored-resumes").download(pdfPath);
  if (error || !file) throw new Error(`Could not load the tailored PDF: ${error?.message ?? "missing"}`);
  const filename = `${candidateName} - Resume - ${company}.pdf`.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ");
  return { filename, contentType: "application/pdf", content: Buffer.from(await file.arrayBuffer()) };
}

/** Saves one written email as a Gmail draft (never sent) and records it for the cooldown. */
async function saveDraft(
  admin: SupabaseClient,
  userId: string,
  jobId: string,
  accessToken: string,
  attachment: Attachment,
  companyKey: string,
  e: { id: string; to_email: string; subject: string; body_html: string; body_text: string },
) {
  const d = await gmailCreateDraft(accessToken, { to: e.to_email, subject: e.subject, html: e.body_html, text: e.body_text, attachments: [attachment] });
  await admin
    .from("outreach_emails")
    .update({ status: "drafted", gmail_draft_id: d.draftId, gmail_message_id: d.messageId, gmail_thread_id: d.threadId, drafted_at: new Date().toISOString() })
    .eq("id", e.id);
  // permanent record for the cooldown (a draft counts as "contacted", even if never sent: the safe side)
  await admin.from("contact_log").insert({ user_id: userId, email: e.to_email.toLowerCase(), company_key: companyKey, job_id: jobId, kind: "initial" });
}

/**
 * The "Draft email" button on a contact card: the user deliberately asks for one more draft
 * (e.g. the jobs@ inbox the automatic run skipped because of the 3-draft limit).
 * Same rules as the run: confirmed email only, cooldown respected, PDF attached, never sent.
 */
export async function draftForContact(admin: SupabaseClient, userId: string, jobId: string, contactId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  return withUserAi(admin, userId, () => draftForContactWork(admin, userId, jobId, contactId));
}

async function draftForContactWork(admin: SupabaseClient, userId: string, jobId: string, contactId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const { data: c } = await admin
    .from("decision_makers")
    .select("id, name, title, email, email_status, is_generic")
    .eq("user_id", userId)
    .eq("job_id", jobId)
    .eq("id", contactId)
    .maybeSingle();
  if (!c) return { ok: false, error: "Contact not found." };
  if (!c.email || !isConfirmed(c)) return { ok: false, error: "This contact has no confirmed email, so JobPilot won't draft one (we never guess)." };

  const { data: run } = await admin.from("outreach_runs").select("status").eq("user_id", userId).eq("job_id", jobId).maybeSingle();
  if (run?.status === "running" || run?.status === "queued") return { ok: false, error: "Outreach is still running for this job. Try again when it finishes." };

  const { data: existing } = await admin
    .from("outreach_emails")
    .select("id, decision_maker_id, to_email, subject, body_html, body_text, status")
    .eq("user_id", userId)
    .eq("decision_maker_id", c.id)
    .maybeSingle();
  if (existing?.status === "drafted") return { ok: true };

  if (!existing) {
    const { days } = await personCooldown(admin, userId);
    const last = (await recentlyContacted(admin, userId, [c.email], days)).get(c.email.toLowerCase());
    if (last) return { ok: false, error: `You already contacted ${c.email} on ${new Date(last).toDateString()} (your ${days}-day cooldown).` };
  }

  const [{ data: job }, { data: research }, { data: variantRow }, { data: masterRow }] = await Promise.all([
    admin.from("jobs").select("title, company_name, company_domain, description").eq("id", jobId).single(),
    admin.from("company_research").select("brief").eq("user_id", userId).eq("job_id", jobId).maybeSingle(),
    admin.from("resume_variants").select("variant_json, pdf_path").eq("user_id", userId).eq("job_id", jobId).maybeSingle(),
    admin.from("resumes").select("parsed_json").eq("user_id", userId).eq("is_master", true).maybeSingle(),
  ]);
  if (!job || !variantRow?.pdf_path) return { ok: false, error: "The tailored resume PDF is missing. Run the AI agents first." };

  try {
    const { accessToken } = await getAccessToken(admin, userId, "gmail");
    const brief = (research?.brief as CompanyBrief) ?? null;
    const variant = variantRow.variant_json as Resume;
    const candidateName = (masterRow?.parsed_json as Resume | null)?.full_name || variant.full_name;
    const email = existing ?? (await writeAndStore(admin, userId, jobId, { job, brief, variant, candidateName }, c));
    const attachment = await loadAttachment(admin, variantRow.pdf_path, candidateName, job.company_name);
    const known = domainOf(brief?.website) ?? domainOf(job.company_domain);
    const companyKey = isCompanySite(known) && known ? known : norm(job.company_name);
    await saveDraft(admin, userId, jobId, accessToken, attachment, companyKey, { ...email, to_email: c.email });
    return { ok: true };
  } catch (err) {
    console.error("[draftForContact]", jobId, err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not make the draft." };
  }
}

export async function runOutreach(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean } = {}) {
  return withUserAi(admin, userId, () => outreachWork(admin, userId, jobId, opts));
}

async function outreachWork(admin: SupabaseClient, userId: string, jobId: string, opts: { force?: boolean }) {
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

    // ---- Hunter and Apollo are OPTIONAL: if one fails in any way we switch it off for this run and carry on ----
    // (job-posting + company-site emails still work; the Connectors card shows what happened)
    const optionalProvider = async (provider: "hunter" | "apollo", label: string, counter: "hunter_calls" | "apollo_calls") => {
      const loaded = await loadCredentials<ApiKeyCredentials>(admin, userId, provider).catch(() => null);
      let key: string | null = null;
      if (loaded && (loaded.status === "expired" || loaded.status === "revoked")) note(`${label} needs reconnecting (Connectors page), so it was skipped this time.`);
      else if (loaded) key = loaded.credentials.api_key;
      let worked = false;
      const failed = async (err: unknown) => {
        key = null; // no more calls to this provider in this run
        const msg = err instanceof Error ? err.message : "unknown error";
        if (err instanceof ConnectorError && err.needsReconnect) {
          await markConnection(admin, userId, provider, "expired", msg).catch(() => undefined);
          note(`${msg} It's marked “Reconnect needed” on Connectors. Continued without ${label}.`);
        } else if (err instanceof ConnectorError && /limit|credits/i.test(msg)) {
          await markConnection(admin, userId, provider, "error", msg).catch(() => undefined);
          note(`${msg} Continued without ${label}.`);
        } else {
          note(`${label} was unavailable (${msg}). Continued without it.`);
        }
      };
      return {
        connected: !!loaded,
        get on() {
          return !!key;
        },
        call: async <T,>(fn: (key: string) => Promise<T>): Promise<T | null> => {
          if (!key) return null;
          try {
            summary[counter] = ((summary[counter] as number) ?? 0) + 1;
            const r = await fn(key);
            worked = true;
            return r;
          } catch (err) {
            await failed(err);
            return null;
          }
        },
        /** worked again after an earlier credits/error problem: show it as healthy on the card */
        settle: async () => {
          if (worked && loaded?.status === "error") await markConnection(admin, userId, provider, "connected", null).catch(() => undefined);
        },
      };
    };
    const hunter = await optionalProvider("hunter", "Hunter", "hunter_calls");
    const apollo = await optionalProvider("apollo", "Apollo", "apollo_calls");
    const hunterCall = hunter.call;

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
      // optional like Apollo/Hunter: if it fails, the job post, Apollo and Hunter can still give confirmed emails
      let web: WebPeople = { company_website: null, people: [], published_emails: [] };
      let webFailed = false;
      try {
        web = await findPeopleOnWeb({ company: job.company_name, domain, jobTitle: job.title, location: job.location, context: brief?.one_liner ?? job.description ?? "" });
      } catch (err) {
        webFailed = true;
        console.error("[outreach] web people search failed, continuing", jobId, err);
        note(`Web search for people failed (${err instanceof Error ? err.message.slice(0, 120) : "unknown error"}). Continued with the job post, Apollo and Hunter.`);
      }
      summary.web_people = web.people.length;
      if (!domain) {
        const found = domainOf(web.company_website);
        if (isCompanySite(found)) {
          domain = found;
          note(`Found the company website: ${found}`);
          // remember it, so the brief (and future runs) know it too
          if (brief) await admin.from("company_research").update({ brief: { ...brief, website: `https://${found}` } }).eq("user_id", userId).eq("job_id", jobId);
        } else {
          note("Couldn't identify the company's own website, so Apollo, Hunter and company-site checks were skipped.");
        }
      }
      if (!web.people.length && !webFailed) note("Web research found no named people at this company.");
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
      if (hunter.on && d) {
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
      }

      // Apollo: people at this domain (search is FREE; emails are revealed later, only for the people we pick)
      if (apollo.on && d) {
        // one after the other: if the first fails (bad key, limit), the second is skipped instead of failing twice
        const recruiters = await apollo.call((key) => apolloPeopleSearch(key, d, { titles: ["recruiter", "talent acquisition", "head of talent", "hr manager", "people partner", "hiring manager"] }, 15));
        const leaders = await apollo.call((key) => apolloPeopleSearch(key, d, { seniorities: ["owner", "founder", "c_suite", "vp", "head", "director", "manager"] }, 25));
        const found = [...(recruiters ?? []), ...(leaders ?? [])].filter((p, i, all) => p.has_email && all.findIndex((x) => x.id === p.id) === i);
        summary.apollo_people = found.length;
        for (const a of found) {
          // same person already known? (search hides most of the surname: "Priya S***")
          const initial = a.last_name?.[0]?.toLowerCase();
          const existing = named.find((p) => {
            const [first, ...rest] = norm(p.name).split(" ");
            return first === norm(a.first_name) && (!initial || rest.at(-1)?.[0] === initial);
          });
          if (existing) {
            existing.apollo_id ??= a.id;
            existing.title ??= a.title;
          } else {
            const name = [a.first_name, a.last_name].filter(Boolean).join(" ");
            named.push({ source: "apollo", apollo_id: a.id, name, title: a.title, linkedin_url: null, evidence_url: null, email: null, email_status: "none", email_note: null, is_generic: false });
          }
        }
      }
      if (!hunter.connected && !apollo.connected) note("Hunter and Apollo not connected: named people can only be emailed if their address is published.");

      // AI picks the best 3 named people for THIS role
      const top = named.length ? await rankPeople(named, job, brief, 3) : [];

      // Apollo: reveal the picked people's WORK emails in one call (1 credit each). Only "verified" counts.
      const toReveal = top.filter((p) => p.apollo_id && !isConfirmed(p));
      if (apollo.on && toReveal.length) {
        const revealed = (await apollo.call((key) => apolloRevealEmails(key, toReveal.map((p) => p.apollo_id!)))) ?? [];
        for (const p of toReveal) {
          const r = revealed.find((x) => x.id === p.apollo_id);
          if (!r) continue;
          if (r.name && p.source === "apollo") p.name = r.name; // full surname comes with the reveal
          p.title ??= r.title;
          p.linkedin_url ??= r.linkedin_url;
          if (!r.email) {
            p.email_note = "Apollo has no work email for this person";
            continue;
          }
          if (d && !r.email.endsWith(`@${d}`) && !r.email.split("@")[1]?.endsWith(`.${d}`)) {
            p.email_note = `Apollo's email (${r.email}) isn't on ${d}. No draft.`;
            continue;
          }
          p.email = r.email;
          if (r.email_status === "verified") Object.assign(p, { email_status: "verified", email_note: "Verified by Apollo" });
          else Object.assign(p, { email_status: "unverified", email_note: `Apollo: ${r.email_status ?? "unknown"} (not verified)` });
        }
      }

      // Confirm the remaining picked people's emails with Hunter (find, then verify). Never guess.
      if (d) {
        for (const p of top) {
          if (!hunter.on) break; // not connected, or switched off after a failure
          if (isConfirmed(p)) continue;
          if (!p.email) {
            const parts = p.name.split(/\s+/);
            if (parts.length < 2 || p.name.includes("*")) continue; // need a full name (Apollo hides surnames until revealed)
            const found = await hunterCall((key) => hunterFindEmail(key, d, parts[0], parts[parts.length - 1]));
            if (!found) {
              if (hunter.on) p.email_note = "Hunter has no email for this person";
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
      // worked again after an earlier credits/error problem: show it as healthy on the card
      await hunter.settle();
      await apollo.settle();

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
    summary.contacts = contacts?.length ?? 0;
    summary.confirmed = confirmed.length;

    // ---- cooldown guard: never email the same address twice within the user's cooldown ----
    // (contact_log survives "Search again", so re-runs can't re-draft people either)
    const { data: already } = await admin.from("outreach_emails").select("decision_maker_id").eq("user_id", userId).eq("job_id", jobId);
    const done = new Set((already ?? []).map((r) => r.decision_maker_id));
    const cooldown = await personCooldown(admin, userId);
    const recent = await recentlyContacted(admin, userId, confirmed.map((c) => c.email!), cooldown.days);
    const eligible: typeof confirmed = [];
    for (const c of confirmed) {
      const last = done.has(c.id) ? undefined : recent.get(c.email!.toLowerCase()); // already written for this job: finish its draft
      if (!last) {
        eligible.push(c);
        continue;
      }
      const until = new Date(new Date(last).getTime() + cooldown.days * 86_400_000);
      await admin
        .from("decision_makers")
        .update({ email_note: `Already contacted on ${new Date(last).toDateString()}. No new draft until ${until.toDateString()} (your ${cooldown.days}-day cooldown).` })
        .eq("id", c.id);
      note(`Skipped ${c.name}: already contacted on ${new Date(last).toDateString()} (cooldown).`);
    }
    summary.cooldown_skipped = confirmed.length - eligible.length;
    // prefer named people; one shared inbox is enough
    const chosen = [...eligible.filter((c) => !c.is_generic), ...eligible.filter((c) => c.is_generic).slice(0, 1)].slice(0, MAX_DRAFTS);

    // company cooldown: in manual runs this is only a heads-up (Autopilot skips such companies entirely)
    const companyKey = domain ?? norm(job.company_name);
    const lastCompany = await lastCompanyContact(admin, userId, companyKey, jobId);
    if (lastCompany) note(`Heads-up: you already contacted ${job.company_name} on ${new Date(lastCompany).toDateString()} about another job.`);

    if (!chosen.length) {
      for (const s of ["write_emails", "gmail_drafts"] as const) steps = { ...steps, [s]: { status: "done", finished_at: now() } };
      note(
        confirmed.length
          ? "Everyone with a confirmed email was contacted recently, so no new drafts were made."
          : "No confirmed email found, so no drafts were made. Use the Apply link or reach out on LinkedIn.",
      );
      await save({ status: "done", current_step: null, steps, summary });
      return;
    }

    // ------------------------------------------------------------ 2. write_emails
    await setStep("write_emails", { status: "running", started_at: now() });
    for (const c of chosen) {
      if (done.has(c.id)) continue;
      await writeAndStore(admin, userId, jobId, { job, brief, variant, candidateName }, c);
    }
    await setStep("write_emails", { status: "done", finished_at: now() });

    // ------------------------------------------------------------ 3. gmail_drafts
    await setStep("gmail_drafts", { status: "running", started_at: now() });
    const { accessToken } = await getAccessToken(admin, userId, "gmail");
    const attachment = await loadAttachment(admin, variantRow.pdf_path, candidateName, job.company_name);

    const { data: pending } = await admin
      .from("outreach_emails")
      .select("id, decision_maker_id, to_email, subject, body_html, body_text")
      .eq("user_id", userId)
      .eq("job_id", jobId)
      .eq("status", "written")
      .is("gmail_draft_id", null);
    let drafted = 0;
    const chosenIds = new Set(chosen.map((c) => c.id));
    for (const e of pending ?? []) {
      if (!e.to_email || !chosenIds.has(e.decision_maker_id)) continue;
      await saveDraft(admin, userId, jobId, accessToken, attachment, companyKey, { ...e, to_email: e.to_email });
      drafted++;
    }
    summary.drafts = drafted;
    await admin.from("contacted_companies").upsert({ user_id: userId, company_key: companyKey, last_contacted_at: now() }, { onConflict: "user_id,company_key" });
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
