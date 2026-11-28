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

> ⏸️ **Parked** by decision (2026-11-29); Phase 3 was done first.

**Goal:** a chat interface that acts on connected platforms.

### Tasks
- [ ] `apps/worker` agent runtime: Claude tool-use loop where the tools come from the MCP servers the user has connected
- [ ] Copilot chat UI with streaming responses, tool-call cards ("Reading your posts…") and approve/reject buttons for actions
- [ ] **Voice profile**: import past LinkedIn posts (LinkedIn data-export upload or paste, see CONNECTORS.md), then Claude extracts tone, structure, hook style, emoji and hashtag habits, and post length. Stored in `voice_profiles`.
- [ ] **Post Studio**: "Write a post about X in my voice" gives 2–3 variants, which you edit and then **Publish to LinkedIn** (explicit click) or schedule
- [ ] Chat commands that work in P2: write post, summarise profile, improve headline/about, "what jobs should I target?"
- [ ] Conversation history in `copilot_threads` / `copilot_messages`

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

## Phase 5: Outreach, Decision Makers → Apollo → Gmail Drafts (≈ 2 weeks)

**Goal:** the full end-to-end loop for one job, then N in parallel.

### Tasks
- [ ] **Decision-Maker Agent**: uses Apollo People Search (company domain + title filters: hiring manager, engineering/department head, recruiter or talent acquisition), then Claude ranks candidates against the JD and picks the **top 3** with reasoning
- [ ] **Email enrichment** through the Apollo enrichment endpoint (uses the user's credits). Keep only verified or likely-valid emails. Record credit usage.
- [ ] **Email Writer Agent**: one personalised email per decision maker, using the company research, the person's role, the JD and the tailored resume. Short, specific and human, with a subject line and an optional follow-up.
- [ ] Quality gate: a reviewer pass that checks tone, length, spam words, factual claims against the resume, and the correct name and company
- [ ] `gmail` MCP tool `create_draft`: a MIME message with the tailored PDF attached, saved as a **draft** (never sent)
- [ ] `outreach_emails` table with status `drafted`, plus the Gmail draft ID and a deep link
- [ ] Job Workspace: decision-maker cards, email previews, an "Open in Gmail" link

### Exit criteria
✅ Pick N jobs → for each, 3 decision makers → emails found → 3 drafts with PDF attached appear in Gmail, without anyone opening LinkedIn, Apollo or Gmail during the run.

---

## Phase 6: Autopilot, Daily Automation (≈ 2 weeks)

**Goal:** fully hands-off. The user wakes up to N drafts.

### Tasks
- [ ] Autopilot settings: daily N, run time (user's timezone), minimum match score, emails per job, Apollo credit cap and AI budget cap per day
- [ ] Scheduler in the worker: runs P3 → P4 → P5 for the top N new jobs each day, with no duplicates and skipping companies already contacted
- [ ] Run dashboard: live progress per job and step, failures with a reason and a retry button
- [ ] Morning digest: in-app plus an email summary listing the drafts ready to send
- [ ] **Follow-ups**: after X days with no reply, draft a polite follow-up in the same Gmail thread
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
