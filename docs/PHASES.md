# JobPilot AI: Phased Roadmap

Each phase ships something **usable and deployed** to Hostinger. Don't start a phase until the previous phase's exit criteria pass.

```
P0 Foundation ─► P1 Connectors ─► P2 Copilot + LinkedIn Posts ─► P3 Job Discovery
                                                                       │
P7 Launch ◄─ P6 Autopilot (daily) ◄─ P5 Outreach (Apollo+Gmail) ◄─ P4 Per-job Agents
```

Estimates assume one full-stack developer working with AI assistance.

---

## Phase 0: Foundation (≈ 1–2 weeks)

**Goal:** a user can sign up, build a profile, upload a resume and set preferences, and the app is live on Hostinger.

### Tasks
- [x] Monorepo: pnpm workspaces, TypeScript, ESLint (Turborepo and Prettier skipped for simplicity)
- [x] `apps/web`: Next.js 15, Tailwind 4, Motion, hand-built UI components, base layout (sidebar: Dashboard, Jobs, Copilot, Connectors, Profile, Settings)
- [x] Supabase project: Auth (email+password, magic link; Google sign-in ready but off), `profiles` table, RLS
- [x] Onboarding wizard:
  - Personal info, target roles, seniority, years of experience
  - **Priorities:** work mode (remote / hybrid / onsite, ranked), locations, min salary and currency, company size, industries, notice period, visa needs, companies to exclude
  - Resume upload (PDF/DOCX) to Supabase Storage `resumes/`
- [x] Resume parser: send the PDF to Claude (document input) and get structured `resume_json` back (structured outputs): experience, skills, education, projects, achievements
- [x] Editable "Master Profile" page (the source of truth for every agent)
- [x] `infra/`: Dockerfile, docker-compose, Nginx site + certbot
- [x] Hostinger VPS deploy (manual `redeploy.sh`) + CI on GitHub Actions; auto-deploy workflow ready but off ([DEPLOYMENT.md](DEPLOYMENT.md))

### Exit criteria
✅ Sign up → onboarding → resume parsed → profile editable → live at `https://jobpilot.88.222.213.55.nip.io` (**Phase 0 done, 2026-11-28**)

---

## Phase 1: Connectors Hub (≈ 2 weeks)

**Goal:** users connect third-party accounts once from a single page.

### Tasks
- [x] `packages/connectors`: provider modules (Google, LinkedIn, Apollo) + registry + vault
- [x] **Token vault**: AES-256-GCM encryption of OAuth tokens and API keys before storing them in `connections`, with the key held only on the server
- [x] **Gmail** (Google OAuth + PKCE, `gmail.compose`, auto-refresh, test draft): code done; *Google credentials not configured yet; stays in Testing mode by decision*
- [x] **LinkedIn** (OpenID Connect + *Share on LinkedIn* `w_member_social`): identity and posting
- [x] **Apollo** (user pastes their own API key, which we validate and encrypt)
- [x] **Job sources** toggles: LinkedIn, Indeed and Naukri listings via aggregator APIs, plus Greenhouse, Lever and Ashby boards (see [CONNECTORS.md](CONNECTORS.md))
- [x] Connectors page: cards showing status (connected / expired / error), last sync, scopes, a Disconnect button and a Reconnect CTA
- [ ] ⏸️ *Moved to Phase 2:* `packages/mcp-servers`: skeleton MCP servers for gmail, linkedin, apollo and jobs, each authenticated per user by a short-lived internal token
- [x] Token refresh: done *on demand* (refreshed when used) instead of a background job

### Exit criteria
✅ Connect and disconnect each platform. Tokens are encrypted at rest. Health checks show green. (**Phase 1 done, live 2026-11-29.** Notes: [learning/PHASE-1.md](learning/PHASE-1.md))

---

## Phase 2: AI Copilot + LinkedIn Post Studio (≈ 2 weeks)

> Resumed 2026-12-01 after Phases 3–6a. 2a + 2b built; 2c (Post Studio) next.

**Goal:** a chat interface that acts on connected platforms.

### Tasks
- [x] **2a: JobPilot MCP server** at `/api/mcp` (Streamable HTTP, stateless, built per request and bound to one user). 9 tools: `get_my_profile`, `list_job_matches`, `get_job_details`, `get_agent_status`, `get_last_search` (read-only); `run_job_search`, `run_agent_crew`, `run_outreach`, `set_job_status` (actions). One server instead of several per-platform servers: the tools reuse the app's own code (`lib/agents/launch.ts`, `lib/jobs/run-search.ts`).
- [x] Per-user auth: **personal tokens** (Settings → Use JobPilot in Claude; hashed, revocable, works with Claude Code) + **short-lived signed internal tokens** for the in-app Copilot
- [x] **2b: Copilot engine**: our server is an MCP *client* of its own MCP server; Claude gets the tools and runs a tool-use loop (max 8 steps) in the web app (no separate worker needed at our size)
- [x] Copilot chat UI with streaming (NDJSON) tool-call cards and **Approve / Reject** for every action tool (`readOnlyHint: false`)
- [ ] ⏸️ A `gmail.create_draft` tool for free-form emails: later; drafts are made by the outreach agent today
- [ ] **Voice profile**: import past LinkedIn posts (LinkedIn data-export upload or paste, see CONNECTORS.md), then Claude extracts tone, structure, hook style, emoji and hashtag habits, and post length. Stored in `voice_profiles`.
- [ ] **Post Studio**: "Write a post about X in my voice" gives 2–3 variants, which you edit and then **Publish to LinkedIn** (explicit click) or schedule
- [ ] Chat commands that work in P2: write post, summarise profile, improve headline/about, "what jobs should I target?"
- [x] Conversation history in `copilot_threads` / `copilot_messages` (tool calls included, plus the pending approval)

### Exit criteria
✅ Prompt *"Review my earlier LinkedIn posts and write a new post in my style about …"* → post generated → published to LinkedIn from JobPilot.

---

## Phase 3: Job Discovery & Matching (≈ 2 weeks)

**Goal:** a ranked feed of best-matching jobs.

### Tasks
- [x] Ingestion adapters: **Remotive** (keyless), **JSearch v5** (LinkedIn/Indeed/Shine… via Google for Jobs), **Adzuna** (local test only: free tier is 25 calls), normalised into `packages/jobs`
- [ ] ⏸️ Greenhouse / Lever / Ashby boards: later, with a company watchlist
- [ ] ⏸️ `jobs` MCP server: with Phase 2 (Copilot)
- [x] Dedupe fingerprint (ignores city/brackets in titles) + rehash script; jobs older than 45 days filtered
- [x] ~~Embeddings + pgvector~~ → replaced by a free **keyword pre-score** (top 24 go to the AI)
- [x] **Hard filters** from the user's priorities: work mode, location, salary, excluded companies
- [x] **Match agent**: Claude scores the top candidates 0–100 using a rubric (skills, seniority, domain, priorities) and returns *why it matches* and *gaps*
- [x] Jobs feed UI: score, reasons, gaps, Save / Hide / Applied, live streamed progress, quotas ("Start pipeline" arrives in Phase 4)
- [ ] ⏸️ Copilot command: "Find me 10 remote backend roles in fintech": with Phase 2

### Exit criteria
✅ The user sees a ranked list of relevant jobs with explanations and can pick the ones to pursue. (**Phase 3 done 2026-11-29.** Notes: [learning/PHASE-3.md](learning/PHASE-3.md))

---

## Phase 4: Per-Job Agent Crew, Research & Resume (≈ 2–3 weeks)

**Goal:** for each selected job, an agent researches the company and produces a tailored resume PDF.

### Tasks
- [x] Orchestrator: `job_pipelines` (one per job) with checkpointed per-step state; finished steps are skipped on retry *(batch-level `pipeline_runs` comes with Phase 6)*
- [ ] ⏸️ BullMQ queue + worker: moved to Phase 6 (daily batches). Phase 4 runs one job at a time in the background on the web server.
- [x] **Company Research Agent** (Claude + web search/fetch): what the company does, products, recent news and funding, tech stack, culture, the team behind the role, and talking points that link the user's background to the company. Output is a structured `company_research` record with sources.
- [x] **Resume Tailor Agent**: rewrites summary and bullet emphasis and reorders skills to match the JD's keywords. **Never invents experience** (enforced by code guards: identities/dates fixed, no new skills, no new numbers). Output is `resume_variant_json` plus a change log.
- [x] ATS keyword-coverage score (before → after), with honest "missing keywords"
- [x] PDF renderer: ~~Playwright~~ → **@react-pdf/renderer** (no headless browser), ATS-friendly template, saved to private `tailored-resumes/{user}/{job}.pdf`
- [x] Job Workspace page: live agent stepper, research brief, resume diff, PDF preview and download, re-run/retry

### Exit criteria
✅ Run the agents on any job → research brief + tailored PDF visible in the UI; failed steps retry without redoing finished ones. (**Phase 4 done 2026-11-29**, one job at a time; batches of 5+ in Phase 6. Notes: [learning/PHASE-4.md](learning/PHASE-4.md))

---

## Phase 5: Outreach, Decision Makers → Verified Emails → Gmail Drafts (≈ 2 weeks)

**Goal:** the full end-to-end loop for one job, then N in parallel.

> **Change of plan (2026-11-29):** Apollo's free plan blocks the people/enrichment APIs and we stay free-only, so contacts come from an **evidence ladder** instead. **Rule: no guessed emails, ever.** A draft is only made for an email that is (1) printed in the job posting, (2) published on the company's own website (our code re-opens the page and checks), or (3) marked "valid" by Hunter's verifier. Apollo stays as an optional connector.

### Tasks
- [x] **Decision-Maker Agent**: web research (search + fetch) for real people with evidence, plus Hunter domain search; Claude ranks candidates against the JD and picks the **top 3** with reasoning
- [x] **Email confirmation** via the evidence ladder above. Hunter (bring-your-own key, encrypted) finds and verifies emails; "accept_all"/"unknown" never get a draft
- [x] **Hunter is optional and fail-safe**: an invalid key marks the card "Reconnect needed", used-up credits show on the card, outages skip Hunter. The run always continues with ranks 1–2
- [x] **Email Writer Agent**: one personalised email per confirmed contact (named person or shared hiring inbox), using the company brief, the person's role, the JD and the tailored resume
- [x] Quality gate: code review of length, recipient name, company, spam words, at most one "!", and no numbers that aren't in the resume/brief; one revision
- [x] Gmail draft: a MIME message with the tailored PDF attached, saved as a **draft** (never sent)
- [x] `outreach_emails` (status `written` → `drafted`, Gmail ids) + `outreach_runs` progress table
- [x] Job Workspace **Outreach** tab: contact cards with how each email was confirmed + proof link, email previews, "Open in Gmail"
- [x] Company website discovery when the job board doesn't provide it (job boards / LinkedIn rejected)
- [x] **Apply manually** page: good matches with no confirmed email, with the apply link, the tailored resume, LinkedIn contacts and an "I applied" tracker
- [x] **Agent runs** page: every job the crew/outreach worked on, with counts, per-step status and filters
- [x] First real end-to-end run checked by the user; learning notes: [learning/PHASE-5.md](learning/PHASE-5.md)
- [x] Running N jobs in a batch: done by **Autopilot** (Phase 6a): top N per day, one after another by design (gentle on the shared server and free API quotas)
- ↪️ Moved to Phase 2: a `gmail` MCP tool `create_draft`. Not a missing feature: drafts already work through our direct Gmail code; MCP only exposes the same action to the future chat Copilot.

### Exit criteria
✅ Pick a job → 3 decision makers → confirmed emails → 3 drafts with the PDF attached appear in Gmail, without opening LinkedIn, Hunter or Gmail during the run. (**Phase 5 done 2026-11-29**, one job at a time; first real run: Mercor → 3 Hunter-verified contacts, 3 drafts, 1 Hunter credit. Notes: [learning/PHASE-5.md](learning/PHASE-5.md))

---

## Phase 6: Autopilot, Daily Automation (≈ 2 weeks)

**Goal:** fully hands-off. The user wakes up to N drafts.

### Tasks
#### Milestone 6a: Autopilot core (built 2026-11-30)
- [x] Autopilot settings (per user): on/off, jobs per day (1–10), run hour in the user's timezone, minimum match score, search on/off, outreach on/off, person + company cooldown days (`autopilot_settings`)
- [x] Scheduler: an in-process tick every 5 min (`instrumentation.ts` → `lib/autopilot/scheduler.ts`); on in production, off in local dev unless `AUTOPILOT_SCHEDULER=on`. The unique `(user_id, run_date)` row in `autopilot_runs` is the lock, so a day never runs twice; stale runs are marked interrupted. (A Redis/BullMQ worker isn't needed at our size.)
- [x] Daily flow: search (shared `lib/jobs/run-search.ts`) → pick top N new matches ≥ min score, one per company, skipping companies in cooldown → agent crew → outreach, one job at a time; one failing job never stops the others
- [x] Autopilot page: settings, "Run now", recent runs with live per-job progress
- [x] **Contact cooldown guard** via `contact_log` (all drafts, survives "Search again"). Original notes:
  - **Today's gap:** re-running the *same* job never duplicates, but a *different* job at the same company can draft to the same person or `careers@` again. `contacted_companies` is recorded but not yet checked. "Search again" can also re-draft people who already have a Gmail draft.
  - **Per person:** never draft to an email address drafted to in the last **30 days** (across all jobs). Show the contact as "Already contacted on {date}, follow-up due {date}" instead.
  - **Per company:** at most **one outreach per company every 14 days**. A second role at the same company goes into the follow-up ("I also saw you're hiring for X"), not a new cold email.
  - "Search again" must skip anyone who already has a draft.
  - Both day counts are **the user's own settings** (preference-driven, not hard-coded); the values above are only defaults.
  - Count anyone JobPilot drafted to as **contacted** for the cooldown, even if the user never pressed Send (the safe side).
- [x] Run dashboard: the Agent runs page (Phase 5) + the Autopilot page's per-job progress

#### Milestone 6b: Drafts → Sent → Replied tracking (decided 2026-11-30: **option B**)
- [ ] **Gmail `gmail.metadata` scope** (read-only *headers*: who, when, which thread; never email bodies). Needs: add the scope on the Google Cloud consent screen, then the user presses **Reconnect** on the Gmail card once. Fine while the Google app stays in Testing mode. (Option A, "draft disappeared = probably sent", was rejected: it can't tell sent from deleted.)
- [ ] **Gmail sync**: for each `drafted` outreach email, check the message/thread: sent → `sent` + real send time; a message from the recipient in the thread → `replied`. Runs when the Jobs page opens and on every scheduler tick.
- [ ] **Jobs tabs**: Matches · Saved · **Drafts ready** (Gmail drafts made, none sent yet) · **Applied** (you sent ≥1 email *or* applied on the posting yourself; date = actual send time) · Hidden
- [ ] **Replied** badge on jobs/contacts; a reply stops all follow-ups to that person
- [ ] **Follow-ups** (below) only to people who were sent an email and didn't reply
- [ ] Morning digest: in-app plus an email summary listing the drafts ready to send
- [ ] Per-user daily AI budget cap (cost guard), shown on the Autopilot page
- [ ] **Follow-ups instead of repeats**: after X days (user setting, default 7) with no reply, draft a short, polite follow-up **in the same Gmail thread** (we already store `gmail_thread_id`). At most 2 follow-ups, then stop. Until reply detection exists, the user can mark a contact "Replied" / "Not interested", and that contact is never contacted again.
- [ ] **Application tracker** (Kanban): Drafted → Sent → Replied → Interview → Offer / Rejected, with sent and replied status detected from Gmail (needs an extra read scope, as an opt-in)
- [ ] Notifications (in-app; WhatsApp/Telegram optional later)

### Exit criteria
✅ Turn on Autopilot. The next morning, N drafts are in Gmail and a digest is waiting, with zero manual steps.

---

## Phase 7: Production Hardening & Launch (≈ 2–3 weeks, can overlap P6)

- [ ] **Google OAuth verification**: `gmail.compose` is a restricted scope, so you need app verification plus a security assessment before going past 100 test users. Start early, since it takes weeks.
- [ ] **LinkedIn app review** for any extra products
- [ ] Billing: Stripe (global) and/or Razorpay (India) with plans based on daily N and credits
- [ ] Usage metering: AI tokens, Apollo credits and runs per user
- [ ] Observability: Sentry, structured logs, BullMQ dashboard, uptime monitoring
- [ ] Security: rate limiting, RLS audit, secrets rotation, backups, audit log
- [ ] Legal: Privacy Policy, Terms, data deletion, and cold-email compliance notes (CAN-SPAM/GDPR/DPDP)
- [ ] Admin panel: users, runs, errors, costs
- [ ] Landing page + waitlist

---

## Phase 8+: Growth features (see [IDEAS.md](IDEAS.md))

Chrome extension, interview prep packs, referral finder, salary insights, cover letters, a JobPilot MCP server for Claude Desktop, and mobile app.
