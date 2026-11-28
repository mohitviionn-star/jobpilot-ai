# Phase 5 Learning Notes: Outreach (Right People → Confirmed Emails → Gmail Drafts)

> **Goal:** for a job you picked, find the right people at the company, get their **confirmed** emails, write a personal email to each, and save it as a Gmail draft with the tailored resume attached.
> **Status:** ✅ Working. First real run (Mercor): company website found → 3 relevant people → 3 emails **verified by Hunter** → 3 Gmail drafts with the PDF attached. Cost: **1 Hunter credit** + a few cents of AI.

---

## 1. The big picture

```
Job Workspace → Outreach tab → "Find contacts & draft emails"
                    │ startOutreach()  (server action, returns immediately)
                    ▼
        runOutreach() in the background (same pattern as Phase 4)
 ┌───────────────────────────────────────────────────────────────────────────┐
 │ 1. FIND PEOPLE                                                             │
 │    a. emails printed in the job posting                (rank 1: published) │
 │    b. web research: company website, real people, emails on the company's │
 │       own pages → CODE re-opens each page to confirm  (rank 2: published)  │
 │    c. Hunter domain search: people + emails Hunter found publicly          │
 │    d. AI ranker picks the best 3 for THIS role                             │
 │    e. Hunter finder/verifier for the picked 3          (rank 3: verified)  │
 │ 2. WRITE EMAILS   only for confirmed contacts, then a code review          │
 │ 3. GMAIL DRAFTS   MIME email + tailored PDF attached → drafts (never sent) │
 └───────────────────────────────────────────────────────────────────────────┘
        no confirmed email? → contact shown with LinkedIn, job goes to "Apply manually"
```

---

## 2. Key concepts

### 2.1 Evidence over guessing (the most important rule of this phase)
A common trick is to guess emails from a pattern: if the company uses `first.last@acme.com`, "Priya Shah" must be `priya.shah@acme.com`. **We don't do this.** A wrong address wastes the whole effort (and a bounce hurts your Gmail reputation). So an email may only get a draft if we have **evidence**:

| Rank | Evidence | `email_status` |
|------|----------|----------------|
| 1 | Printed in the job posting | `published` |
| 2 | Printed on the company's **own** website (we re-checked the page) | `published` |
| 3 | Hunter's verifier says the mailbox **exists** | `verified` |
| ✗ | Server accepts any address (can't tell) | `likely`: no draft |
| ✗ | Not checked, or the check failed | `unverified` / `none`: no draft |

The UI shows *how* each email was confirmed, with a **proof** link. You can always check it yourself.

### 2.2 Don't trust the AI's word: check claims in code
The research agent might say "careers@acme.com is on acme.com/jobs". Our code (`pageShowsEmail`) **opens that page itself** and searches it for that exact address (also decoding tricks like `name [at] acme.com` or `&#64;`). If it isn't there, the email is dropped and the run notes say why. Same idea as Phase 4's honesty guards: **prompts are requests, code is a guarantee.**

### 2.3 How email verification works (and why "catch-all" can't be verified)
Verifiers like Hunter talk to the company's mail server the way a sending server would (**SMTP**), and ask "would you accept mail for this address?" *without* actually sending anything.
- **valid:** the server confirmed the mailbox exists.
- **invalid:** the server said "no such user".
- **accept_all (catch-all):** the server says "yes" to **every** address, even `xyz123@company.com`, so a "yes" proves nothing. We treat it as unconfirmed.
- **unknown:** the server didn't answer clearly (timeouts, greylisting).

### 2.4 Finding the company's domain first
Job boards like Himalayas often don't tell us the company's website, and without a domain Hunter can't search. Our first run found **0 contacts** because of this. Fix: the people finder identifies the company's **own** site, rejects job boards and social sites (LinkedIn, Crunchbase…), and saves it to the brief for next time. Lesson: **when a result is "0", find out why before believing it.**

### 2.5 Optional integrations must fail safely
Hunter is a nice-to-have, not a requirement. Every Hunter call goes through one wrapper (`hunterCall`):
- **Key rejected (401):** the Connectors card is marked "Reconnect needed", Hunter is switched off for the rest of the run, and the run **continues** with ranks 1–2.
- **Credits used up (429):** the card shows the message, and the run continues.
- **Network or server problem:** Hunter is skipped for this run only.
- If the card already says "Reconnect needed", Hunter isn't called at all.

This is called **graceful degradation**: the product gets a bit less powerful instead of breaking.

### 2.6 Spending credits wisely
Free plans are small, so the order matters:
1. Free sources first (job posting, company site).
2. **One** domain search (1 credit), which often returns several people *with* verification status.
3. Only for the **top 3** picked people still missing a confirmed email: finder, then verifier.

The Mercor run needed just 1 credit because the domain search already contained valid emails.

### 2.7 Shared inboxes vs named people
`careers@`, `jobs@`, `hr@` are **shared inboxes**. They're valid targets (the company asked for applications there), but there's no person to greet. The writer greets "Hi Acme team," and the reviewer checks for that instead of a first name. We prefer named people, and at most one shared inbox per job.

### 2.8 Writing emails a human would send
The writer gets the company brief, the person's role, the job description and the **tailored** resume, so the email matches the attached PDF. The code reviewer then checks:
- length (aim 120–180 words)
- the recipient's first name in the greeting, and the company mentioned
- no spammy phrases or placeholders like `[Name]`
- at most one "!"
- **no numbers that aren't in your resume or the company brief** (no invented metrics)

If something fails, the AI gets **one** revision with the exact problems listed.

### 2.9 Drafts, never sends
JobPilot only has the `gmail.compose` permission and only creates **drafts**. You read, edit and press Send yourself. This keeps you in control and keeps the app's Google permissions small.

### 2.10 Never lose a job: Agent runs + Apply manually
- **Agent runs** (`/runs`): every job the agents touched, with per-step dots and a plain status (*drafts ready*, *apply manually*, *needs retry*…). Everything is in the database, so it survives logout.
- **Apply manually** (`/apply`): good matches with no confirmed email. Email is one route; applying on the posting is another, and these must not be forgotten.

### 2.11 Recorded for later: cooldown + follow-ups (Phase 6)
Re-running the same job never duplicates drafts, but a different job at the same company could email the same person again. Before daily automation we add a **cooldown guard** (per person 30 days, per company 14 days, both user settings) and **follow-ups in the same Gmail thread** instead of repeats. See [PHASES.md](../PHASES.md#phase-6-autopilot-daily-automation--2-weeks).

---

## 3. What we built

| Piece | File |
|-------|------|
| Migrations (outreach tables; Hunter provider, evidence columns, `outreach_runs`) | `supabase/migrations/20261129300000_phase5_outreach.sql`, `20261129400000_phase5_contacts.sql` |
| Hunter client (account, domain search, finder, verifier) | `packages/connectors/src/providers/hunter.ts` |
| People finder (email extraction, page check, web research, ranker) | `apps/web/src/lib/agents/people-finder.ts` |
| Email writer + reviewer | `apps/web/src/lib/agents/email-writer.ts` |
| Outreach runner | `apps/web/src/lib/agents/outreach.ts` |
| Server actions | `apps/web/src/lib/actions/outreach.ts`, `connectors.ts` (`connectApiKey`) |
| UI: Outreach tab, Agent runs, Apply manually, Hunter card | `components/workspace/outreach-panel.tsx`, `components/runs/runs-view.tsx`, `components/apply/apply-manually-view.tsx`, `components/connectors/connectors-view.tsx` |

---

## 4. Problems we hit

| Problem | Cause | Fix / lesson |
|---------|-------|--------------|
| Apollo returned "not accessible with this API key" | The free plan blocks people/enrichment APIs | Switched to the evidence ladder + Hunter. **Check a vendor's free-plan limits before designing around it.** |
| Only ~2% of job postings contain an email | Most companies want you to use their apply form | Web research + Hunter, and the **Apply manually** page for the rest |
| Hunter signup rejected Gmail | B2B tools require a work email | Signed up with a work address |
| Connectors page crashed (`reading 'tile'`) | Hunter was added to the list before its card design existed | Added its brand entry. **Lists and their lookups must change together.** |
| First Mercor run: 0 contacts | No company website known, so Hunter and the site check never ran | The agent now finds the company's own website and saves it |
| ✉️ emoji showed as a broken box | Emoji support differs between systems and fonts | Use an icon component instead of an emoji |
| An API key was highlighted in the editor while chatting | Highlighted text is sent along with the message | Regenerate the key; never highlight secrets |

---

## 5. Check yourself
1. Why don't we email `priya.shah@acme.com` if the company's pattern is `first.last`?
2. Hunter says an address is `accept_all`. Why is that not good enough?
3. The AI says an email is printed on `acme.com/careers`. What does our code do before trusting it?
4. Your Hunter key is revoked mid-run. What does the user see, and what happens to the run?
5. Why do we pass the **tailored** resume (not the master) to the email writer?
6. Why does the page-check refuse URLs that aren't on the company's own domain?

<details><summary>Answers</summary>

1. It's a guess. People have nicknames, middle names, duplicates (`priya.shah2`), or left the company. A wrong address bounces and the whole effort is wasted; bounces also hurt your sender reputation.
2. The mail server says "yes" to every address, so a "yes" doesn't prove this mailbox exists.
3. It downloads that page itself and looks for the exact address (decoding `[at]` / `&#64;`). Not found means the email is dropped.
4. The Hunter card shows "Reconnect needed"; the run continues with job-posting and company-site emails, and the run notes explain what happened.
5. The email and the attached PDF must tell the same story with the same facts.
6. Safety and relevance: an email is only "published by the company" if it's on the company's site, and refusing other hosts (and raw IP addresses) stops anyone from making our server fetch internal or unrelated URLs (this attack is called **SSRF**).
</details>

---

## 6. Know your tools: theory of every library and integration used in Phase 5

### 6.1 Hunter.io API (v2)
- **What:** a B2B service that collects work emails that appear publicly on the web, and verifies mailboxes.
- **Auth:** API key in the `X-API-KEY` header. We use the header (not `?api_key=`), so the key never appears in URLs or logs.
- **Endpoints we use:**

| Endpoint | Does | Cost |
|----------|------|------|
| `GET /v2/account` | plan + remaining credits (our "Test" button) | free |
| `GET /v2/domain-search?domain=` | people Hunter found for a domain, with position, LinkedIn, sources, verification status | 1 credit |
| `GET /v2/email-finder?domain=&first_name=&last_name=` | the address Hunter has evidence for, for one person | 1 credit if found |
| `GET /v2/email-verifier?email=` | `valid` / `invalid` / `accept_all` / `unknown`… | verification credit |

- **Status codes:** `401` bad key · `429` limit reached · `202` verification still running (we treat it as unknown) · `451` the person asked Hunter not to process their data (we respect that).
- Docs: https://hunter.io/api-documentation/v2

### 6.2 SMTP and mailbox verification
**SMTP** (Simple Mail Transfer Protocol) is how mail servers hand emails to each other. A verifier connects to the domain's mail server (found via its **MX** DNS record) and starts a delivery (`RCPT TO:<address>`) without sending a message. The reply code tells whether the mailbox exists. Catch-all servers accept everything, which is why `accept_all` can't be confirmed.

### 6.3 Gmail API: drafts with attachments
- `POST /gmail/v1/users/me/drafts` with `{ message: { raw } }`, where `raw` is the whole email in **MIME** format, base64url-encoded.
- **MIME structure:** `multipart/mixed` → (`multipart/alternative` → `text/plain` + `text/html`) + the PDF part (`Content-Type: application/pdf`, `Content-Disposition: attachment; filename="…"`, base64 body).
- The response gives a draft id, message id and **thread id**. We store all three; the thread id is what Phase 6 follow-ups will reply into.
- **Scope:** `gmail.compose` (create and edit drafts). Reading replies would need an extra read scope later.
- Docs: https://developers.google.com/workspace/gmail/api/guides/drafts

### 6.4 Claude: agent research + structured ranking
- **People finder:** `web_search` + `web_fetch` server tools (Phase 4 theory), with a `pause_turn` loop, then a cheap second call with `zodOutputFormat(WebPeopleSchema)`, which keeps only facts present in the notes.
- **Ranker:** a small structured call (`RankedPeopleSchema`). Candidates are labelled `C1, C2…`, and the AI answers with labels, which code maps back. The AI never retypes names or emails, so it can't alter them.
- **Writer:** structured output (`OutreachEmailSchema`: subject, greeting, paragraphs, sign-off); **code** assembles the final text, HTML and signature.

### 6.5 Regular expressions for emails
`[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}` with the `g` (all matches) and `i` (any case) flags. On top of the pattern we filter out file names (`logo@2x.png`), no-reply/legal/support inboxes and placeholder domains (`example.com`). Real-world emails are messy, so a regex finds **candidates**; the evidence rules decide what's trusted.

### 6.6 Server-side `fetch` safely (SSRF)
When our server fetches a URL chosen by someone else (here, the AI reading web pages), an attacker could point it at internal addresses (`http://169.254.169.254/…`, `localhost`). **SSRF** (Server-Side Request Forgery) means tricking a server into making requests for you. Our guards:
- only `http(s)`
- only the company's own domain (or its subdomains)
- no raw IP addresses
- a 10-second timeout (`AbortSignal.timeout`) and a size cap

### 6.7 Supabase: constraints and RLS for new tables
- **CHECK constraints** (e.g. `email_status in (...)`) make the database reject impossible values, even if code has a bug. Changing allowed values = `drop constraint` + `add constraint` in a new migration (never edit an applied migration).
- **New tables** follow the same recipe as before: RLS on, a "read own" policy, `revoke all`, then grant only `select` to `authenticated`. The server writes with the admin client.

### 6.8 Email deliverability basics (why "drafts + verified only" matters)
- **Bounces** (sending to addresses that don't exist) lower your sender reputation; too many and Gmail may throttle or flag you.
- **Personal, low-volume, one-to-one emails** with a clear reason to write are what inboxes expect from people. Mass identical emails look like spam.
- **Follow-ups beat repeats:** reply in the same thread, a few days apart, at most twice (planned for Phase 6).
- Cold outreach rules differ by country (CAN-SPAM, GDPR, India's DPDP): be honest about who you are, keep it relevant, stop when asked. Covered in Phase 7 (Launch).
