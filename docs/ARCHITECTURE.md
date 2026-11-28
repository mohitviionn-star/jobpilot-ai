# JobPilot AI: System Architecture

## 1. High-level view

```
                          ┌──────────────────────── Hostinger VPS (Docker Compose) ────────────────────────┐
 Browser ──HTTPS──► Caddy ┤                                                                                │
                          │  apps/web (Next.js)          apps/worker (Node)            MCP servers         │
                          │  ─ UI / API routes   ──►     ─ BullMQ consumers   ──MCP──► ─ gmail            │
                          │  ─ OAuth callbacks   enqueue ─ Agent orchestrator          ─ linkedin         │
                          │  ─ SSE progress      ◄──     ─ Cron scheduler              ─ apollo           │
                          │          │                          │                      ─ jobs             │
                          │          └──────── Redis ───────────┘                      ─ resume           │
                          └──────────┬───────────────────────────┬───────────────────────────┬────────────┘
                                     │                           │                           │
                              Supabase (cloud)            Claude API                Third-party APIs
                         Auth · Postgres+pgvector    claude-opus-5-5           Google/Gmail · LinkedIn
                         Storage · RLS · Realtime    web_search / web_fetch    Apollo · Job aggregators · ATS
```

**Why this split?**
- **web** stays fast and stateless. It never runs long agent work itself.
- **worker** does all long-running work: pipelines that take minutes, retries, parallelism and cron.
- **MCP servers** wrap each third-party API once. The **chat copilot** and the **pipeline agents** both use the same tools, so there's one integration per platform.
- **Supabase Realtime** pushes pipeline progress to the UI without polling.

---

## 2. The MCP layer

Each connector is an MCP server (`@modelcontextprotocol/sdk`, Streamable HTTP transport, reachable only inside the Docker network).

| MCP server | Example tools |
|------------|---------------|
| `gmail` | `create_draft(to, subject, html, attachments[])`, `list_threads(query)`, `get_thread(id)` |
| `linkedin` | `get_profile()`, `get_voice_samples()`, `create_post(text, visibility)` |
| `apollo` | `search_people(domain, titles[], seniority[])`, `enrich_person(id or name+domain)`, `get_organization(domain)` |
| `jobs` | `search_jobs(query, filters)`, `get_job(id)`, `list_company_board(ats, slug)` |
| `resume` | `get_master_resume()`, `save_variant(json)`, `render_pdf(variant_id, template)` |

**Per-user auth:** the worker mints a short-lived signed JWT (`sub = user_id`, `scopes`) for each agent run. The MCP server checks it, loads that user's decrypted token from the vault, and calls the third-party API. Raw tokens never reach the LLM or the browser.

**Agent ↔ MCP:** the worker's agent runtime uses an MCP client to list tools from the servers the user has connected. It turns them into Claude tool definitions, runs the tool-use loop, and sends each `tool_use` back to the right MCP server.

> Later: expose a **public JobPilot MCP server** so users can drive JobPilot from Claude Desktop or Claude.ai ("find me jobs and draft outreach").

---

## 3. Multi-agent pipeline

Orchestration is **controlled by our code** (a deterministic state machine). Claude makes the decisions *inside* each step. This keeps runs predictable, resumable and cheap to retry.

```
Daily trigger (cron per user TZ)  or  "Start pipeline" button
        │
        ▼
 ┌──────────────┐   top N new jobs
 │ Match Agent  │──────────────────────┐
 └──────────────┘                      ▼
                     ┌─────── fan-out: one job_pipeline per job (BullMQ, concurrency-limited) ───────┐
                     │                                                                                │
                     │  1. Company Research Agent   (Claude + web_search/web_fetch)  → research brief │
                     │  2. Resume Tailor Agent      (Claude + resume MCP)            → variant JSON   │
                     │  3. PDF Render               (Playwright, no LLM)             → PDF in Storage │
                     │  4. Decision-Maker Agent     (Claude + apollo.search_people)  → top 3 people   │
                     │  5. Email Enrichment         (apollo.enrich_person)           → verified emails│
                     │  6. Email Writer Agent       (Claude)                         → 3 emails       │
                     │  7. Reviewer Agent           (Claude, quality gate)           → pass / rewrite │
                     │  8. Gmail Draft              (gmail.create_draft + PDF)       → 3 drafts       │
                     └────────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
 Run summary → digest notification → "N drafts ready in Gmail"
```

### Step state machine (`pipeline_steps`)
```
pending → running → succeeded
                 ↘ failed (attempt < max) → retry with backoff
                 ↘ failed (final) → job_pipeline = needs_attention   (other jobs continue)
                 ↘ skipped (e.g. no decision makers found → fallback: generic careers email / recruiter)
```
- Each step writes its **output to the DB before** it's marked succeeded. A restart resumes from the last successful step and never repeats paid work (Apollo credits, LLM calls).
- **Idempotency keys** (`job_pipeline_id + step + person_id`) prevent duplicate drafts.
- "Don't stop until it's done": the run finishes when every job is `completed`, `needs_attention` or `skipped`. One failure never blocks the others.

### Agent design rules
- **Structured outputs** (Zod → JSON schema) for every agent, so there's no fragile text parsing.
- **Model:** `claude-opus-5-5` with adaptive thinking by default. Each agent's model and effort can be set in `packages/agents/config.ts` so cost can be tuned per step later.
- **Grounding:** the Resume Tailor and Email Writer get the *master resume* and must only use facts from it. The Reviewer checks every claim against it.
- **Prompt caching:** stable system prompts and the user's master profile go first, so the many per-job calls reuse the cache.
- **Budgets:** a per-user daily AI budget and Apollo credit cap are enforced by the orchestrator before each step.
- **Refusals and errors:** check `stop_reason` and treat a refusal as a step failure with a reason.

---

## 4. Key flows

### Connect a platform (OAuth)
`/connectors` → `GET /api/connect/{provider}` (state + PKCE) → provider consent → `/api/connect/{provider}/callback` → exchange code → **encrypt** → `connections` row → health check → card turns green.

### Copilot chat
UI → `POST /api/copilot` → enqueue `copilot` job → worker runs the agent loop with the user's MCP tools → streams tokens and tool events through Supabase Realtime/SSE → any **write action** (publish post, create draft) asks for approval in the UI unless the user has pre-approved it in Autopilot.

### Gmail draft with attachment
Build an RFC 822 multipart/mixed message (HTML body + PDF), base64url-encode it, and call `users.drafts.create`. Store `draft_id` and the message link.

---

## 5. Security

| Concern | Approach |
|---------|----------|
| Data isolation | Supabase **RLS** on every table (`user_id = auth.uid()`). The worker uses the service role but always filters by user. |
| Secrets | OAuth tokens and API keys encrypted with AES-256-GCM (`ENCRYPTION_KEY` in env, never in the DB). |
| LLM exposure | Tokens never go into prompts. Tools run server-side. |
| Prompt injection | Job descriptions and web pages are **untrusted data**. Write tools (send/post) are never auto-run because of web content. Gmail only creates *drafts*. |
| Abuse | Rate limits per user, daily caps on drafts and Apollo credits |
| Compliance | Drafts only (the user sends), an opt-out line template, honouring "do not contact" lists |

---

## 6. Tech choices at a glance

- **Language:** TypeScript everywhere (shared Zod types from DB to agent to UI)
- **Packages:** `@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`, `@supabase/supabase-js`, `bullmq`, `ioredis`, `googleapis`, `playwright`, `zod`, `next`, `tailwindcss`, `shadcn/ui`
- **Embeddings:** Voyage AI or Supabase's built-in `gte-small` (Claude does not provide embeddings), stored in pgvector
