# JobPilot AI ✈️

> Your autonomous job-search co-pilot. Connect your accounts once. Every morning, open Gmail and find **N ready-to-send, personalised outreach emails** to the decision makers behind your best-matching jobs, each with a resume tailored to that job attached.

---

## What it does

| # | Capability | Phase |
|---|------------|-------|
| 1 | Sign up, build your JobPilot profile, upload your resume (auto-parsed) and set preferences such as remote, hybrid or onsite, locations, salary and roles | 0 |
| 2 | **Connectors Hub**: connect LinkedIn, Gmail and Apollo, and turn on job sources (LinkedIn/Indeed/Naukri listings via aggregators, plus company ATS boards) | 1 |
| 3 | **AI Copilot chat** that works across your connected platforms through MCP tools, e.g. *"Review my earlier LinkedIn posts and write a new post in my style about …"* | 2 |
| 4 | **Job discovery and matching**: finds and ranks jobs against your profile, resume and priorities, with a reason for each score | 3 |
| 5 | **Per-job agent crew**: researches the company and writes a tailored resume as a PDF | 4 |
| 6 | **Outreach agent**: finds 3 decision makers, gets their emails from Apollo, writes a personalised email and saves it as a **Gmail draft** with the resume attached | 5 |
| 7 | **Autopilot**: runs daily, finishes every job end to end with retries, and sends a morning digest. You only review and click *Send*. | 6 |
| 8 | Production hardening, billing and Google verification | 7 |

You never have to open the third-party platforms. JobPilot works with them through their APIs.

---

## Tech stack

| Layer | Choice | Why |
|-------|--------|-----|
| Frontend + API | **Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui** | One codebase for the UI, API routes and OAuth callbacks |
| Auth, DB, storage | **Supabase** (Postgres, Auth, Storage, RLS, pgvector) | Login, row-level security, file storage for resumes and PDFs, vector search |
| Background jobs | **Node worker + BullMQ + Redis** | Long-running, retryable, parallel agent pipelines and daily cron |
| AI | **Claude API** (`@anthropic-ai/sdk`), default model `claude-opus-5-5` | Agents, tool use, web search/fetch, PDF understanding |
| Tools layer | **MCP servers** (`@modelcontextprotocol/sdk`): Gmail, LinkedIn, Apollo, Jobs, Resume | One tool interface shared by the chat copilot and the pipeline agents |
| PDF | HTML resume templates rendered by **Playwright (Chromium)** | Good-looking ATS-friendly PDFs |
| Hosting | **Hostinger KVM VPS** + Docker Compose behind host Nginx + certbot (HTTPS) | Hostinger shared hosting can't run workers or Chromium. A VPS can. |
| CI/CD | GitHub Actions to GHCR to SSH deploy | Push to `main` and it's live |

---

## Folder structure

```
jobpilot-ai/
├── apps/
│   ├── web/                 # Next.js: UI, API routes, OAuth callbacks
│   └── worker/              # Node: queues, agent orchestrator, cron scheduler
├── packages/
│   ├── agents/              # Agent definitions: prompts, tools, output schemas
│   ├── mcp-servers/         # gmail/ linkedin/ apollo/ jobs/ resume/  (one MCP server each)
│   ├── connectors/          # OAuth flows, API clients, encrypted token vault
│   ├── db/                  # Supabase clients + generated types
│   ├── resume/              # Resume parsing, templates, PDF rendering
│   └── shared/              # Zod schemas, types, constants, utils
├── supabase/
│   ├── migrations/          # SQL migrations (tables, RLS, pgvector)
│   └── seed.sql
├── infra/
│   ├── docker-compose.yml
│   ├── nginx/jobpilot.conf
│   └── docker/              # Dockerfiles for web, worker, mcp
├── docs/                    # All planning docs (start with PHASES.md)
├── .env.example
└── README.md
```

---

## Documentation

| Doc | What's inside |
|-----|---------------|
| [docs/PHASES.md](docs/PHASES.md) | Phase-by-phase roadmap with tasks, deliverables and exit criteria |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, multi-agent pipeline, MCP layer, data flow |
| [docs/CONNECTORS.md](docs/CONNECTORS.md) | What each platform's API actually allows, and how we work within it |
| [docs/DATABASE.md](docs/DATABASE.md) | Supabase schema, RLS and storage buckets |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Step-by-step Hostinger VPS deployment |
| [docs/IDEAS.md](docs/IDEAS.md) | Product ideas for full automation and better outcomes |
| [docs/learning/](docs/learning/README.md) | 📚 Learning notes for each phase: what was built, why, and the theory behind it |

---

## Quick start

```bash
pnpm install
cp .env.example .env.local      # fill in your keys
pnpm db:push                    # apply database migrations to Supabase
pnpm dev                        # website on http://localhost:3000
```

---

## Core principles

1. **Human-in-the-loop for anything outbound.** JobPilot drafts emails and posts. You send them.
2. **Never fabricate.** Tailored resumes reorder and reword real experience only, and every change is shown as a diff.
3. **Official APIs only.** No scraping with your credentials, so no risk of account bans.
4. **Resumable pipelines.** Every step is checkpointed. A failure in one job never stops the others.
5. **Your data is yours.** Row-level security on every table, encrypted tokens, and one-click disconnect and delete.
