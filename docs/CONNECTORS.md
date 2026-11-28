# Connectors: What Each Platform Allows

> **Read this before building.** The biggest risk to JobPilot is assuming platforms offer APIs they don't. This doc says what is **officially possible** and how we deliver the feature anyway. Re-check each provider's current docs when you implement a connector, because access programs change.

## Summary

| Platform | How the user connects | What we can do | Limits and workaround |
|----------|----------------------|----------------|-----------------------|
| **Gmail** | Google OAuth | Create drafts with attachments, read threads (opt-in) | `gmail.compose` is a **restricted scope**. Up to 100 test users until Google verification plus a security assessment pass (Phase 7). |
| **LinkedIn** | LinkedIn OAuth (OpenID Connect + *Share on LinkedIn*) | Sign-in identity, name, email, photo. **Publish posts** for the member (`w_member_social`). | **Reading your past posts** (`r_member_social`) and **job search** are partner-only APIs. Workaround below. |
| **Apollo.io** | User pastes **their own API key** | People search by company and title, person enrichment (emails), org data | **The free plan blocks people/enrichment APIs** (checked 2026-11-29), so Apollo is optional and not used by outreach today. |
| **Hunter.io** | User pastes **their own API key** (encrypted) | Domain search (public people + emails), email finder, **email verifier** | Free plan has a small monthly credit allowance; signup needs a work email. Optional and fail-safe: a bad key marks the card "Reconnect needed" and outreach continues without it. **Only `valid` emails get drafts.** |
| **Indeed** | Job-source toggle (no user login) | Indeed listings via aggregator APIs | Indeed has no open job-search API for new partners. |
| **Naukri.com** | Job-source toggle (no user login) | Naukri-listed roles via aggregators where available, plus direct company ATS boards | No public API. Coverage depends on the aggregator. |
| **Company ATS boards** | Built-in (no login) | Greenhouse, Lever and Ashby public job-board APIs | Free, reliable, and the freshest data straight from the company |

## ❌ What we will NOT do
- Store users' LinkedIn/Naukri/Indeed **passwords** or automate their logins with browser bots. It breaks those platforms' Terms of Service and gets **user accounts banned**. That would undo the whole product.
- Auto-send cold emails. We create **drafts** only.

---

## LinkedIn in detail

**Self-serve products to enable in the LinkedIn Developer Portal:**
1. *Sign In with LinkedIn using OpenID Connect*: scopes `openid profile email`
2. *Share on LinkedIn*: scope `w_member_social` (create posts, images and articles for the member)

**"Review my earlier posts" without the restricted read API:** build a **Voice Profile** from one of these sources:
1. **LinkedIn data export (recommended):** the user goes to LinkedIn → Settings → Data privacy → *Get a copy of your data*, then uploads the ZIP to JobPilot. We parse `Shares.csv` (their posts) and `Profile.csv`. It's one-time and takes about 10 minutes for LinkedIn to prepare.
2. **Paste posts:** paste 5–20 favourite posts.
3. **Auto-capture going forward:** every post published through JobPilot is saved to the voice profile automatically.

Claude then extracts a style guide (tone, hooks, sentence length, formatting, emoji and hashtag use, CTA style), which is used for every new post.

---

## Job sources in detail

Job search uses **platform-level API keys** (ours, not the user's). The user only toggles sources on or off.

| Source type | Options (pick 1–2 to start) | Notes |
|-------------|-----------------------------|-------|
| Aggregator APIs | **JSearch** (RapidAPI, built on Google for Jobs, covers LinkedIn/Indeed/Glassdoor/others), **SerpApi Google Jobs**, **Adzuna** (has an India endpoint) | Paid per request. Cache results and dedupe. |
| ATS boards | Greenhouse `boards-api.greenhouse.io`, Lever `api.lever.co/v0/postings`, Ashby posting API | Free and public. Keep a growing list of target-company board slugs. |
| User-supplied | Paste a job URL or JD text | Always available as a fallback |

Each source is an adapter inside the `jobs` MCP server that returns the normalised `Job` type (`packages/shared/schemas/job.ts`).

---

## Gmail in detail

- **Scopes:** `gmail.compose` (create drafts), plus optional `gmail.readonly` or `gmail.metadata` for reply tracking in Phase 6 (ask only when the user turns on tracking)
- **Draft creation:** `users.drafts.create` with a base64url-encoded MIME message containing the HTML body and the tailored PDF
- **Verification timeline:** start Google's OAuth verification as soon as the Phase 1 UI is ready. It needs a privacy policy, a demo video, a verified domain, and an annual security assessment for restricted scopes.

---

## Apollo in detail

- The user provides their own API key (Settings → API in Apollo). We validate it with a cheap call, then encrypt and store it.
- **Flow:** organisation lookup by company domain → people search with title and seniority filters → Claude ranks the people → enrichment for the top 3 only, to save credits
- Store the email status Apollo returns (verified or likely) and skip unverified emails by default
- Show "credits used today / cap" in the UI. The orchestrator refuses to go over the cap.

---

## Adding a new connector (template)

```
packages/connectors/<name>/
  ├── oauth.ts       # authorize URL, code exchange, refresh (or apiKey validation)
  ├── client.ts      # typed API client
  └── index.ts       # implements Connector interface
packages/mcp-servers/<name>/
  └── server.ts      # MCP tools that call client.ts
```
Register it in `packages/connectors/registry.ts`. The Connectors page card is generated from the registry.
