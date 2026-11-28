# Phase 4 Learning Notes: Per-Job Agent Crew (Research + Tailored Resume + PDF)

> **Goal:** for any job you pick, AI agents research the company, tailor your resume honestly, and produce a PDF.
> **Status:** ✅ Working in the app. Example real run: research 54 s → tailor 14 s → PDF 1 s (71 s total, a few cents).

---

## 1. The big picture

```
Jobs page ── "Run AI agents" ──► Job Workspace (/jobs/[jobId])
                                     │ startPipeline()  (server action, returns immediately)
                                     ▼
                         runPipeline() in the background on our Node server
                         ┌──────────────────────────────────────────────────────┐
                         │ 1. RESEARCH  Claude + web_search + web_fetch → notes   │
                         │              → structured CompanyBrief (2nd cheap call) │
                         │ 2. TAILOR    Claude proposes changes → CODE enforces    │
                         │              honesty rules → variant + keyword scores   │
                         │ 3. PDF       @react-pdf/renderer → private Storage      │
                         └──────────────────────────────────────────────────────┘
                                     │ step status saved after every step
                                     ▼
                         Workspace page polls getPipeline() every 2.5 s → live stepper
```

---

## 2. Key concepts

### 2.1 Agent vs workflow
- A **workflow** is code-controlled: our code decides the order (research → tailor → PDF).
- An **agent** makes its own decisions inside a step: the research agent decides *what* to search and which pages to open.
- JobPilot uses **agents inside a workflow**. The overall process stays predictable, while the open-ended parts (research) stay flexible.

### 2.2 Server tools: web search and web fetch
```ts
tools: [
  { type: "web_search_20260209", name: "web_search", max_uses: 5 },
  { type: "web_fetch_20260209", name: "web_fetch", max_uses: 3 },
]
```
- These run **on Anthropic's servers**, so we don't write search code. Claude calls them and the results come back in the same response.
- `max_uses` caps cost (about $0.01 per search).
- **`pause_turn`**: a long search turn can pause. We send the response back as an assistant message, and the server continues where it stopped.
- We collect the search result URLs from `web_search_tool_result` blocks so the brief cites **real** sources.

### 2.3 Two-pass research (notes → structure)
Searching and producing perfect JSON at the same time is harder for the model. So:
1. **Pass 1** (effort medium, with tools): research freely and write notes with URLs.
2. **Pass 2** (effort low, no tools, structured output): turn the notes into `CompanyBriefSchema`.

This is cheaper, more reliable, and the structuring step can only use facts that are in the notes.

### 2.4 Honesty enforced by code, not just by the prompt
The prompt says "never invent". But **prompts are requests, code is a guarantee**. After the AI answers, `tailor.ts` enforces:

| Rule | How |
|------|-----|
| Employers, titles, dates, education never change | The variant starts as a copy of the **master resume**; only headline, summary, skill order and bullets are replaced |
| No new skills | AI skill list ∩ master skills (case-insensitive); anything else is dropped and logged |
| No invented metrics | Every number in a rewritten bullet must already appear in that role's original text; otherwise the bullet is rejected |
| Something rejected? | The role falls back to its original bullets, and the change log says so ("Guard: …") |

In the real test, the model even chose **not** to call the candidate "Senior" or claim 5+ years, and explained why in the change log.

### 2.5 ATS keyword coverage
**ATS** (Applicant Tracking System) software scans resumes for the job's keywords.
- The tailor returns 10–20 **JD keywords**.
- Code checks each against the resume text **before** and **after**.
- The matching ignores filler words ("Frontend *development*" ≈ "frontend"), treats `HTML/CSS` and `React or Vue` as alternatives, and matches whole words only (**"Java" must not match "JavaScript"**).
- Keywords still missing afterwards are **honest gaps**, shown in grey and never faked.

### 2.6 PDF generation without a browser
`@react-pdf/renderer` builds PDFs from React-like components in plain Node: no headless Chrome, a smaller Docker image. The layout is ATS-friendly: one column, real text, standard font, no tables or images.

**Gotcha we hit:** Next.js runs server code with React's special *react-server* build, which is missing internals react-pdf needs (`Cannot read properties of undefined (reading 'S')`). Fix: `serverExternalPackages: ["@react-pdf/renderer"]` in `next.config.ts`, so Node loads it directly with the normal React.

### 2.7 Background work + resumable steps
- `startPipeline` saves a `queued` row, then starts `runPipeline` **without awaiting it** (`void …`). This works because our server is a long-lived Node process, not a serverless function.
- Each step writes its output **before** moving on, so a retry skips finished steps (no paying twice for research).
- If the server restarts mid-run, a run untouched for 10 minutes counts as stale and can be restarted.
- Limits: 10 runs per user per day. One run per job at a time.
- *Phase 6* moves this to a proper queue + worker for daily batches of N jobs.

### 2.8 Private files with signed URLs
PDFs live in the private `tailored-resumes` bucket (`{user_id}/{job_id}.pdf`). To show or download one, the server creates a **signed URL**: a link with a secret token that **expires after 10 minutes**. Nobody can guess or reuse it.

---

## 3. What we built

| Piece | File |
|-------|------|
| Migration (job_pipelines, company_research, resume_variants, bucket) | `supabase/migrations/20261129200000_phase4_agents.sql` |
| Schemas (CompanyBrief, TailorOutput, step states) | `packages/shared/src/agents.ts` |
| Research agent | `apps/web/src/lib/agents/research.ts` |
| Tailor agent + guards + keyword scoring | `apps/web/src/lib/agents/tailor.ts` |
| PDF template | `apps/web/src/lib/pdf/resume-pdf.tsx` |
| Pipeline runner | `apps/web/src/lib/agents/pipeline.ts` |
| Server actions (start, poll, PDF link) | `apps/web/src/lib/actions/pipeline.ts` |
| Workspace page + UI | `apps/web/src/app/(app)/jobs/[jobId]/page.tsx`, `components/workspace/workspace-view.tsx` |

---

## 4. Problems we hit

| Problem | Cause | Fix / lesson |
|---------|-------|--------------|
| `React is not defined` in a test | The test runner compiled JSX the old way | A test tsconfig with `"jsx": "react-jsx"`. **The app was fine; the test setup differed.** |
| react-pdf crash (`reading 'S'`) | The react-server build of React | `serverExternalPackages` |
| Name and headline overlapping in the PDF | The large font inherited a tight line height | Own `lineHeight` + margin. **Always look at the output, not just "it ran".** |
| ATS score barely moved (10% → 15%) | All-words-must-match was too strict | Generic words ignored, alternatives, whole-word matching; tested with 9 cases |
| `server-only` blocked a standalone test | That package throws outside Next.js's server mode | A small `--require` preload stub, for tests only |

---

## 5. Check yourself
1. Why does the research agent use two separate Claude calls?
2. The AI writes "Improved load time by 45%" but the original bullet had no number. What happens?
3. Why can't we simply `await runPipeline()` inside the server action?
4. Why are PDF links signed and short-lived?
5. Why must react-pdf be an external server package?

<details><summary>Answers</summary>

1. Researching with tools and producing strict JSON are different jobs. Notes first (flexible), then cheap structured conversion (reliable, facts only from the notes).
2. The number check rejects that bullet (45 isn't in the original). If no valid bullets remain, the original bullets are kept, and the change log records the guard.
3. It takes 1–2 minutes. The browser request would hang or time out, and you couldn't leave the page. Background + polling keeps the UI responsive.
4. The bucket is private. A signed URL proves the server authorised that one file, and it stops working after 10 minutes if it leaks.
5. Next.js bundles server code with React's react-server build, which lacks the reconciler internals react-pdf uses. External packages are loaded by Node with the normal React.
</details>

---

## 6. Know your tools: theory of every library and integration used in Phase 4

### 6.1 Claude tool use: client tools vs server tools
| | **Client tools** (yours) | **Server tools** (Anthropic's) |
|---|---|---|
| Defined as | `{ name, description, input_schema }` | `{ type: "web_search_20260209", name: "web_search" }` |
| Who runs them | **your code**, then you send back `tool_result` | Anthropic's servers, automatically |
| Loop | you loop while `stop_reason === "tool_use"` | results arrive in the same response; resume on `pause_turn` |
| JobPilot | Phase 2 Copilot / MCP (later) | web search + web fetch for research |

- **web_search:** Claude writes queries and gets result lists (`web_search_tool_result` blocks with URLs and titles). Billed per search (~$10 per 1,000).
- **web_fetch:** reads a full page (the URL must already appear in the conversation). The content counts as input tokens.
- **`max_uses`:** a per-request cap on calls, our cost guard.
- Docs: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview

### 6.2 Structured outputs vs tools
Structured outputs (`messages.parse` + Zod) guarantee the **final answer's shape**. Combining long tool use with strict JSON in one call is less reliable, hence our two-pass design: tools first, structure second.

### 6.3 @react-pdf/renderer
- **What:** write PDFs with React-like components: `<Document>` → `<Page size="A4">` → `<View>` (boxes) and `<Text>`, plus `<Link>`. `renderToBuffer(<Doc/>)` returns the file bytes in Node.
- **Styling:** `StyleSheet.create({...})`, a subset of CSS with **flexbox** layout (`flexDirection: "row"`, `justifyContent`), `fontSize`, `lineHeight`, margins, borders. Units are points (1 pt = 1/72 inch).
- **Fonts:** built-ins (`Helvetica`, `Helvetica-Bold`, `Times`, `Courier`) need no files; custom fonts need `Font.register`.
- **Pagination:** content flows onto new pages automatically; `wrap={false}` keeps a block (e.g. a role header) together.
- **ATS tip:** keep real text (not images), one column, standard headings.
- **Next.js gotcha:** list it in `serverExternalPackages` (it needs the normal React build).
- Docs: https://react-pdf.org

### 6.4 Supabase Storage (deeper)
- **Buckets:** top-level containers; `public: false` means every read needs permission.
- **Object paths** like `{user_id}/{job_id}.pdf` let RLS policies check the first folder (`storage.foldername(name)[1]`).
- **Upload:** `storage.from(bucket).upload(path, bytes, { contentType, upsert: true })`; `upsert` overwrites when re-generating.
- **Signed URLs:** `createSignedUrl(path, seconds)` gives a temporary link with a token that stops working after expiry. It's ideal for private downloads and `<iframe>` previews.
- Docs: https://supabase.com/docs/guides/storage

### 6.5 Next.js server actions (deeper)
- A `"use server"` function becomes an HTTP endpoint that React calls for you, with arguments serialised automatically.
- **Long work:** don't `await` minutes-long tasks inside one. Start them in the background (`void task()`) and let the page poll. This only works on a **long-lived server** (our Docker container), not on serverless hosts where the process stops after the response.
- **`revalidatePath()`** refreshes cached pages after data changes.

### 6.6 Polling vs Realtime
- **Polling (what we use):** the client asks `getPipeline()` every 2.5 s while running. It's simple, works everywhere, and costs a few tiny queries.
- **Supabase Realtime (an option later):** the database pushes changes over a WebSocket instead. It needs the table added to the realtime publication plus a subscription. Better at scale; more moving parts.
