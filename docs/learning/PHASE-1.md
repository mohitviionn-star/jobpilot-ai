# Phase 1 Learning Notes: Connectors Hub

> **Goal:** users connect LinkedIn, Gmail and Apollo once, from one page, and JobPilot can act on them safely.
> **Status:** ✅ Live. LinkedIn connect works for any member, Apollo is bring-your-own-key, Gmail code is ready (Google app credentials not configured yet; it stays in Google "Testing" mode by decision).

---

## 1. The big picture

```
Connectors page ──"Connect LinkedIn"──► /api/connect/linkedin ──► LinkedIn consent screen
                                                                     │ user clicks Allow
Connectors page ◄── redirect ◄── /api/connect/linkedin/callback ◄────┘ ?code=…&state=…
                                     │
                                     ├─ check state (anti-CSRF)
                                     ├─ swap code → access token  (server ↔ LinkedIn, secret never in browser)
                                     ├─ read profile (name, photo)
                                     └─ ENCRYPT token → connections table (vault)
```

**Rule of the phase:** tokens and API keys are only ever handled on the server, encrypted at rest, and never sent to the browser.

---

## 2. Setup we did

| What | Where | Notes |
|------|-------|-------|
| LinkedIn **Company Page** "JobPilot AI" (`/company/jobpilot-datallmai`) | linkedin.com | Required: every LinkedIn developer app must belong to a company page (not a personal profile) |
| LinkedIn **developer app** "JobPilot AI" | linkedin.com/developers | Client ID + secret into `.env.local` |
| Products: **Sign In with LinkedIn using OpenID Connect** + **Share on LinkedIn** | app → Products | Unlocks scopes `openid profile email` + `w_member_social`. Without them: `unauthorized_scope_error` |
| Redirect URLs: `http://localhost:3000/api/connect/linkedin/callback` (+ live URL) | app → Auth | LinkedIn refuses any callback not on this list |
| `ENCRYPTION_KEY` (32 random bytes) + `INTERNAL_JWT_SECRET` | generated into `.env.local` (never printed) | **The same key must be used locally and on the server** (one shared database) |
| Server `.env` got 5 new settings | sent with `scp` from a temp file | Never copy secrets by hand through chat or screenshots |

---

## 3. Key concepts

### 3.1 OAuth 2.0 (how "Connect with X" works)
OAuth lets a user give JobPilot **limited** access to their account **without giving us their password**.

| Term | Meaning in JobPilot |
|------|---------------------|
| **Client ID / secret** | JobPilot's own identity at LinkedIn/Google. The secret stays on the server. |
| **Scope** | What we ask permission for (`w_member_social` = post on your behalf) |
| **Consent screen** | The provider's page where the user clicks Allow |
| **Authorization code** | One-time code in the callback URL. Useless on its own. |
| **Access token** | What we actually use to call the API. LinkedIn: about 2 months. Google: 1 hour. |
| **Refresh token** | (Google) lets us get new access tokens while the user is away. LinkedIn doesn't give these to normal apps, so users reconnect every ~60 days. |
| **Redirect URI** | Where the provider sends the user back. Must be pre-registered. |

### 3.2 Two security checks on the callback
- **`state`**: a random value we put in a cookie *and* in the request. If the value that comes back doesn't match the cookie, we reject it. This stops an attacker from tricking you into connecting *their* account (CSRF).
- **PKCE** (Google): we keep a random *verifier* secret and send only its hash. Even a leaked `?code=` is useless without the verifier.

The cookie is `httpOnly` (page JavaScript can't read it), `sameSite=lax`, limited to `/api/connect`, and expires after 10 minutes.

### 3.3 The token vault: AES-256-GCM
File: [packages/connectors/src/crypto.ts](../../packages/connectors/src/crypto.ts)

- **AES-256**: strong symmetric encryption with our 32-byte `ENCRYPTION_KEY`.
- **GCM mode**: also produces an **auth tag**, so any tampering is detected and decryption fails.
- **Random IV per encryption**: the same token encrypts differently every time, so no patterns leak.
- Stored as `v1:<iv>:<tag>:<ciphertext>`. The `v1` prefix allows key rotation later.

Tested: round-trip ✅, different output each time ✅, a single flipped bit is detected ✅.

### 3.4 Column-level security (beyond RLS)
RLS controls **which rows** a user sees. Here we also control **which columns**:
```sql
revoke all on public.connections from anon, authenticated;
grant select (id, provider, status, account_label, …) on public.connections to authenticated;  -- NOT encrypted_credentials
```
Tested with a real logged-in user: reading `encrypted_credentials`, `select *`, insert and update all fail with Postgres error **42501** (permission denied). Only the server, using the **secret/service-role key** (which bypasses RLS), can read or write tokens.

### 3.5 The admin Supabase client
[apps/web/src/lib/supabase/admin.ts](../../apps/web/src/lib/supabase/admin.ts) uses `SUPABASE_SERVICE_ROLE_KEY`. It **bypasses RLS**, so:
- it's marked `server-only` (the build fails if the browser ever imports it)
- every query must filter by the logged-in user's ID itself

---

## 4. What we built

| Piece | File |
|-------|------|
| Migration: `connections`, `job_source_settings` | `supabase/migrations/20261128100000_phase1_connectors.sql` |
| Connectors package (shared with the future worker) | `packages/connectors/` (crypto, vault, Google, LinkedIn, Apollo, MIME email builder, registry) |
| OAuth start / callback routes | `apps/web/src/app/api/connect/[provider]/…` |
| Server actions: connect Apollo, test, disconnect, test draft, job-source toggles | `apps/web/src/lib/actions/connectors.ts` |
| Connectors page (3D cards, status lights, toasts) | `apps/web/src/components/connectors/connectors-view.tsx` |

**Gmail drafts:** emails are built in **MIME** format (the raw text format of every email), with an HTML body + plain-text fallback + attachments, then base64url-encoded for Gmail's API. Ready for Phase 5.

---

## 5. Problems we hit

| Problem | Cause | Fix / lesson |
|---------|-------|--------------|
| "Company page" field rejected the personal profile URL | LinkedIn apps must belong to a Company Page | Created a JobPilot company page |
| Four other "JobPilot" pages in the dropdown | Name collisions | Paste your page's exact URL, never pick by name |
| Live server build failed after deploy | Dockerfile didn't copy the new `packages/connectors/package.json`, so its dependency wasn't installed | Added the COPY line. **Lesson: check CI after every push** (it had failed, unnoticed). |
| `redeploy.sh: No such file` | The server clone was older than the script | `git pull` once by hand |
| A secret ended up in chat | VS Code sends selected text with messages | Copy secrets without sending a message, or move them with `scp` |
| Live email logins went to `localhost:3000` | Live URL missing from Supabase **Redirect URLs**, so Supabase silently used the **Site URL** | Add every environment's URL with `/**`; see DEPLOYMENT.md checklist |
| Gmail for everyone needs paid verification | `gmail.compose` is a Google **restricted scope** (yearly CASA security assessment) | Decision: stay in Testing mode (you + up to 100 test users) |

---

## 6. Check yourself
1. Why does the browser never see the LinkedIn access token?
2. What attack does the `state` parameter prevent?
3. Why must local and live use the **same** `ENCRYPTION_KEY`?
4. RLS already exists, so why also restrict columns on `connections`?
5. Why can't a normal LinkedIn app refresh tokens, and what does that mean for users?

<details><summary>Answers</summary>

1. The code-for-token swap happens server-to-server, the token is encrypted before storage, and the browser can't select that column.
2. CSRF: tricking you into connecting someone else's account (or completing a flow you didn't start).
3. Both read the same `connections` rows; a token encrypted with key A can't be decrypted with key B.
4. RLS limits rows, not columns. Without the column grant, a user could read *their own* ciphertext. That's harmless today, but defence in depth means the browser never gets it at all.
5. LinkedIn only gives refresh tokens to approved partners. Members reconnect when the ~60-day token expires, and the card shows "Reconnect needed".
</details>

---

## 7. Know your tools: theory of every integration used in Phase 1

### 7.1 Google OAuth 2.0 + Google Cloud Console
- **Google Cloud project:** the container for your app's Google settings (APIs enabled, consent screen, OAuth clients).
- **OAuth client (Web application):** gives you a **Client ID** (public) and **Client secret** (server only), plus the list of **authorized redirect URIs**.
- **Consent screen ("Google Auth Platform"):** what users see when connecting: app name, logo, the scopes requested.
  - **Testing mode:** only listed *test users* (up to 100) can connect; they see "Google hasn't verified this app"; **refresh tokens expire after 7 days**.
  - **Production mode:** anyone can connect, but **sensitive/restricted** scopes need Google's verification.
- **Scope classes:** *non-sensitive* (`openid`, `email`, `profile`), *sensitive*, *restricted*. `gmail.compose` is **restricted**: production needs verification **plus a yearly third-party security assessment (CASA)**. That's why JobPilot keeps Gmail in Testing mode for now.
- **Key endpoints:** `accounts.google.com/o/oauth2/v2/auth` (consent), `oauth2.googleapis.com/token` (code → tokens and refresh), `oauth2.googleapis.com/revoke`.
- **Getting a refresh token:** request `access_type=offline` + `prompt=consent`. Google only returns it on consent, so we keep the old one when refreshing.
- Docs: https://developers.google.com/identity/protocols/oauth2/web-server

### 7.2 Gmail API
- **REST API** at `gmail.googleapis.com/gmail/v1/users/me/...`, authenticated with `Authorization: Bearer <access token>`.
- **Endpoints we use:** `GET /profile` (health check), `POST /drafts` with `{ message: { raw } }`.
- **`raw`:** the whole email in **MIME** format, **base64url**-encoded (URL-safe base64: `-` and `_` instead of `+` and `/`).
- **MIME in one paragraph:** an email is text with headers (`To`, `Subject`…) and parts separated by a *boundary* string. `multipart/alternative` holds plain-text + HTML versions; `multipart/mixed` adds attachments; non-ASCII headers use `=?UTF-8?B?…?=` encoding.
- We only ever create **drafts**, never call "send".
- Docs: https://developers.google.com/gmail/api/reference/rest

### 7.3 LinkedIn API
- The **developer app** must belong to a **Company Page**; access is granted per **Product**:
  - *Sign In with LinkedIn using OpenID Connect* → scopes `openid profile email` → `GET /v2/userinfo` (`sub`, `name`, `picture`, `email`).
  - *Share on LinkedIn* → `w_member_social` → `POST /rest/posts` (create posts as the member).
- **Versioned API:** `/rest/...` calls need a `LinkedIn-Version: YYYYMM` header (versions retire after ~1 year, so it's in our env as `LINKEDIN_API_VERSION`) and `X-Restli-Protocol-Version: 2.0.0`.
- **Member URN:** posts are authored by `urn:li:person:<sub>`.
- **Tokens:** ~60 days, with **no refresh token** for normal apps, so users reconnect.
- **Not available to us:** reading members' posts (`r_member_social`) and the Jobs API are partner-only, which is why the voice profile uses the data export and jobs come via JSearch.
- Docs: https://learn.microsoft.com/linkedin/

### 7.4 Apollo.io API
- **What:** a B2B database of companies and people, with an API for search and enrichment (finding emails).
- **Auth:** an API key in the `x-api-key` header. Each user brings **their own** key (and credits).
- **Health check:** `GET /api/v1/auth/health` (no credits used).
- **Credits:** people *search* and especially email *reveal/enrichment* consume credits; some endpoints need a **master key** or a paid plan (checked properly in Phase 5).
- Docs: https://docs.apollo.io

### 7.5 Node `crypto` (AES-256-GCM)
- Built into Node: `createCipheriv("aes-256-gcm", key, iv)` → `update()` + `final()` → `getAuthTag()`; decrypt with `createDecipheriv` + `setAuthTag()`.
- **Key:** 32 random bytes (`openssl rand -base64 32`). **IV:** 12 random bytes per encryption (never reuse one with the same key).
- **GCM** = encryption + integrity: a modified ciphertext fails to decrypt instead of producing garbage.
- Docs: https://nodejs.org/api/crypto.html

### 7.6 Supabase (new concepts this phase)
- **Service role / secret key:** a server-only key that **bypasses RLS**. We use it only in `createAdminClient()` and always filter by user ID ourselves.
- **Column privileges** (`grant select (col1, col2) …`): Postgres can restrict *columns*, not just rows. That's how the browser can never read `encrypted_credentials`.
- **Upsert** (`.upsert(row, { onConflict: "user_id,provider" })`): insert, or update if a row with the same unique key exists.
