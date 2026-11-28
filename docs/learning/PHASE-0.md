# Phase 0 Learning Notes: Foundation

> **Goal of Phase 0:** a user can sign up, build a profile, upload a resume that AI reads automatically, and set job priorities.
> **Status:** ✅ Complete. Live at **https://jobpilot.88.222.213.55.nip.io** (Hostinger VPS, Docker, Nginx, HTTPS).

These notes explain **what** we built, **why** we built it that way, and the **theory** behind each tool, so you can understand and change any part of it yourself.

---

## Table of contents
1. [The big picture](#1-the-big-picture)
2. [Setup we did (accounts, keys, settings)](#2-setup-we-did)
3. [Step-by-step: how Phase 0 was built](#3-step-by-step-how-phase-0-was-built)
4. [Libraries we added and why](#4-libraries-we-added-and-why)
5. [Folder map](#5-folder-map)
6. [Supabase theory you need to know](#6-supabase-theory)
7. [Next.js concepts used](#7-nextjs-concepts-used)
8. [How the main flows work](#8-how-the-main-flows-work)
9. [AI resume parsing explained](#9-ai-resume-parsing-explained)
10. [Animations and 3D explained](#10-animations-and-3d-explained)
11. [Environment variables and secrets](#11-environment-variables-and-secrets)
12. [Git workflow we follow](#12-git-workflow)
13. [Problems we hit and how we fixed them](#13-problems-we-hit-and-fixes)
14. [Commands cheat sheet](#14-commands-cheat-sheet)
15. [Glossary](#15-glossary)
16. [Check yourself](#16-check-yourself)
17. [Deployment: from laptop to the internet](#17-deployment-from-laptop-to-the-internet)

---

## 1. The big picture

```
 ┌──────────── Your browser ────────────┐
 │ Next.js pages (React + Motion)       │
 │ - uploads resume directly to Storage │
 └──────────────┬───────────────────────┘
                │ HTTPS (cookies carry your login)
 ┌──────────────▼──────────────────────┐        ┌─────────────────────┐
 │ Next.js server (apps/web)            │──────► │ Claude API (AI)     │
 │ - middleware: checks login           │        │ reads the resume    │
 │ - server actions: save, parse        │        └─────────────────────┘
 └──────────────┬──────────────────────┘
                │
 ┌──────────────▼──────────────────────┐
 │ Supabase (cloud)                     │
 │ - Auth: users, sessions              │
 │ - Postgres: profiles, preferences,   │
 │   resumes (protected by RLS)         │
 │ - Storage: private "resumes" bucket  │
 └─────────────────────────────────────┘
```

**In one sentence:** the browser shows the pages, the Next.js server does the secure work (saving data, calling the AI), and Supabase stores everything and decides who is allowed to see what.

---

## 2. Setup we did

| # | What | Where | Why |
|---|------|-------|-----|
| 1 | Created the Supabase project `jobpilot-ai` (region **Mumbai / ap-south-1**) | supabase.com | Database, login and file storage in one service. The region can't be changed later, so we picked the one closest to users. |
| 2 | Generated a **strong database password** | Supabase "New project" form | The weak one was rejected, and this password unlocks the whole database. |
| 3 | Kept **Data API + auto RLS** checked | Project creation | Lets the app talk to tables over HTTPS, with security switched on by default |
| 4 | Copied the **Project URL**, **publishable key** and **secret key** | Project Settings → API Keys | The app needs them to connect (see [section 6.3](#63-the-two-keys-publishable-vs-secret)) |
| 5 | Used the **pooler** connection strings (not "direct") | Connect dialog | The direct address is IPv6-only, and many networks (and Hostinger) only have IPv4. |
| 6 | Created the Anthropic API key `mohit-jobpilot-ai-dev`, **90-day expiry** | platform.claude.com → API keys | For AI resume parsing. A dev key with an expiry limits the damage if it leaks. |
| 7 | GitHub repo `mohitviionn-star/jobpilot-ai` with a **repo-local** git identity | GitHub + `git config --local` | This project uses a different GitHub account than the computer's default one. |
| 8 | **Site URL** + **Redirect URLs** (`http://localhost:3000/**`) | Supabase → Authentication → URL Configuration | Supabase only sends users back to URLs on this list (security against phishing). |
| 9 | (Optional) turned off **Confirm email** for development | Supabase → Authentication → Email | The built-in email service sends only a few emails per hour. Turn it back on for production. |

### How the GitHub identity is set (per project)
```bash
git config user.name  "mohitviionn-star"
git config user.email "252561723+mohitviionn-star@users.noreply.github.com"   # GitHub "noreply" address keeps your real email private
git config credential.https://github.com.username "mohitviionn-star"         # tells Git Credential Manager which saved login to use
git remote add origin https://mohitviionn-star@github.com/mohitviionn-star/jobpilot-ai.git
```
Without `--global`, these settings live in `.git/config` and only affect this repo.

---

## 3. Step-by-step: how Phase 0 was built

| Step | What we did | Commit |
|------|-------------|--------|
| 1 | Wrote the plan: README, PHASES, ARCHITECTURE, CONNECTORS, DATABASE, DEPLOYMENT, IDEAS | `docs: initial JobPilot AI plan…` |
| 2 | Created the **monorepo** (`pnpm-workspace.yaml`), generated the Next.js app with `create-next-app`, and made `packages/shared` | `chore: scaffold monorepo…` |
| 3 | Wrote **Zod schemas** for Resume and Preferences (the data's "shape") | same |
| 4 | Wrote the **first database migration** (tables + RLS + storage bucket) and applied it with `pnpm db:push` | same |
| 5 | Built the design system: colours, fonts, Button/Input/Card/TagInput | `feat(web): animated landing page, login/signup…` |
| 6 | Supabase clients (browser, server, middleware) + login protection | same |
| 7 | Animated **landing**, **login**, **signup**, **check-email** pages + auth callback | same |
| 8 | **AI resume parser** + server actions for saving | `feat(web): onboarding wizard, AI resume parsing…` |
| 9 | **Onboarding wizard** (3 steps with 3D flips), dashboard, profile editor, "coming soon" pages | same |
| 10 | 3D tilt cards and the 3D hero scene | same |
| 11 | Ran typecheck + lint, tested every page, tested the AI parser with a sample resume | same |

**Habit to copy:** build a small piece → **typecheck** → test → **commit**. Small commits make mistakes easy to find and undo.

---

## 4. Libraries we added and why

### Frontend and framework
| Library | What it does | Where we use it |
|---------|--------------|-----------------|
| **next** 15 | React framework: pages, routing, server code, bundling | the whole `apps/web` |
| **react** 19 | Builds UI out of components | every page |
| **tailwindcss** 4 | Style with utility classes (`p-4 rounded-xl`) instead of CSS files | every component |
| **motion** (Framer Motion) | Animations: transitions, springs, drag, 3D transforms | auth pages, wizard, dashboard, landing |
| **lucide-react** | Icon set | icons everywhere |
| **clsx** + **tailwind-merge** | Combine CSS classes cleanly (`cn()` helper) | `src/lib/utils.ts` |

### Backend, data and AI
| Library | What it does | Where we use it |
|---------|--------------|-----------------|
| **@supabase/supabase-js** | Talks to Supabase: database queries, auth, storage | everywhere data is read or written |
| **@supabase/ssr** | Stores the Supabase login in **cookies**, so the server also knows who you are | `src/lib/supabase/*` |
| **@anthropic-ai/sdk** | Official client for Claude's API | `src/lib/ai/*` |
| **zod** | Describes and **validates** data shapes | `packages/shared`, server actions, AI output |
| **mammoth** | Pulls plain text out of `.docx` files | DOCX resume parsing |
| **server-only** | Makes the build **fail** if server code gets imported into the browser | AI files, server Supabase client |

### Tooling
| Tool | What it does |
|------|--------------|
| **pnpm** | Package manager. Fast, saves disk space, supports workspaces. |
| **supabase** (CLI, dev dependency) | Applies migrations to the database (`pnpm db:push`) |
| **typescript** | Catches mistakes before running the code |
| **eslint** | Finds code-quality problems |

---

## 5. Folder map

```
JobPilot-ai/
├── apps/web/                         # the Next.js website
│   └── src/
│       ├── app/                      # PAGES (folder = URL)
│       │   ├── page.tsx              # "/" landing page
│       │   ├── (auth)/               # route group: login, signup, check-email (shared split-screen layout)
│       │   ├── (app)/                # route group: logged-in pages with the sidebar
│       │   │   ├── layout.tsx        # guard: must be logged in AND onboarded
│       │   │   ├── dashboard/  profile/  settings/  jobs/  copilot/  connectors/
│       │   ├── onboarding/           # the 3-step wizard
│       │   └── auth/callback, auth/signout   # route handlers (no UI)
│       ├── components/               # reusable UI (ui/, auth/, app/, profile/, onboarding/, marketing/)
│       ├── lib/
│       │   ├── supabase/             # client.ts (browser), server.ts (server), middleware.ts
│       │   ├── ai/                   # anthropic.ts (client), parse-resume.ts
│       │   ├── actions/profile.ts    # server actions (save basics/preferences, parse resume…)
│       │   ├── types.ts              # database row types
│       │   └── utils.ts              # cn(), siteUrl()
│       └── middleware.ts             # runs before every request
├── packages/shared/src/              # Zod schemas shared by every app (resume.ts, preferences.ts)
├── supabase/migrations/              # SQL files that build the database
├── scripts/db.mjs                    # `pnpm db:push` / `pnpm db:status`
├── docs/                             # plans + these learning notes
├── .env.local                        # YOUR SECRETS (never committed)
└── .env.example                      # template showing which variables exist (safe to commit)
```

**Why a monorepo?** In Phase 3+ we add `apps/worker` (the AI agent runner). It reuses the same `@jobpilot/shared` schemas, so the website and the worker always agree on what a "resume" is.

---

## 6. Supabase theory

### 6.1 What Supabase is
Supabase is several services built around one **PostgreSQL** database:

| Service | What it gives us | In JobPilot |
|---------|------------------|-------------|
| **Postgres** | A real SQL database | `profiles`, `preferences`, `resumes` tables |
| **Auth** (GoTrue) | Sign-up, login, magic links, OAuth (Google), sessions | login/signup pages |
| **Data API** (PostgREST) | Turns tables into a REST API automatically. `supabase.from("profiles").select()` becomes an HTTPS call. | every query |
| **Storage** | File storage (like S3), with permissions checked by the same rules as the database | `resumes` bucket |
| **Realtime** | Pushes database changes live to the browser | later: live pipeline progress (Phase 4+) |
| **Edge Functions** | Small server functions | not used yet |

**Key idea:** in Supabase, *the database is the security boundary*. Permissions are written as SQL rules (RLS), not just in app code.

### 6.2 Auth: users, sessions and JWTs
- Users live in a hidden schema table, `auth.users`. We never edit it directly.
- When you log in, Supabase gives you a **session**: an **access token** (a JWT that expires after about 1 hour) and a **refresh token** (used to get new access tokens).
- A **JWT** (JSON Web Token) is a signed note that says "this is user `abc-123`". Supabase can verify the signature, so it can't be faked.
- `@supabase/ssr` stores the session in **cookies**. That's how the *server* (middleware, server components) also knows who you are, not just the browser.
- Our **middleware** calls `supabase.auth.getUser()` on every request. That checks the token with Supabase and refreshes it if it's close to expiring.

> ⚠️ On the server, use `getUser()`, not `getSession()`. `getSession()` trusts the cookie without checking it; `getUser()` verifies it with Supabase.

**Login methods we support:**
| Method | How it works |
|--------|--------------|
| Email + password | `signUp()` / `signInWithPassword()` |
| Magic link | `signInWithOtp()` emails a one-time link. No password. |
| Google (ready, switched off) | `signInWithOAuth({ provider: "google" })`. Needs a Google Cloud OAuth client and `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true`. |

**PKCE flow (what happens when you click an email link):**
1. The browser stores a secret "code verifier" in a cookie when you request the link.
2. Supabase emails you a link → you click → Supabase redirects to `/auth/callback?code=XYZ`.
3. Our callback route calls `exchangeCodeForSession(code)`. Supabase checks the code against the verifier and creates the session.
4. Even if someone steals the link, it won't work without the verifier in *your* browser.

### 6.3 The two keys: publishable vs secret
| Key | Starts with | Who can see it | Power |
|-----|-------------|----------------|-------|
| **Publishable** (old name: anon) | `sb_publishable_` | Anyone. It's in the browser code. | Can only do what **RLS** allows the logged-in user to do |
| **Secret** (old name: service_role) | `sb_secret_` | **Server only. Never in the browser, never in Git.** | **Bypasses RLS**: full access to all data |

In Phase 0 we only use the publishable key, plus the user's login, everywhere. The secret key is for the Phase 3+ background worker.

### 6.4 Row Level Security (RLS): the most important concept
Normally, anyone who can reach a table can read all of its rows. **RLS** adds a filter that Postgres applies to *every* query:

```sql
alter table public.resumes enable row level security;

create policy "resumes: read own" on public.resumes
  for select to authenticated
  using ((select auth.uid()) = user_id);
```
- `enable row level security`: by default, **nobody** can see anything.
- `create policy`: opens a narrow door. "Logged-in users may **select** rows where `user_id` is their own ID."
- `auth.uid()`: a Supabase function that returns the ID of the user making the request (taken from their JWT).
- `using (...)`: the filter for reading, updating and deleting existing rows.
- `with check (...)`: the rule for *new* data (inserts and updates). For example, you can't insert a row with someone else's `user_id`.
- `(select auth.uid())` in brackets: a performance trick, so Postgres calls the function once per query instead of once per row.

**Why it matters:** even if our app code had a bug (for example, forgetting `.eq("user_id", …)`), the database still refuses to return another user's resume. It's security that doesn't depend on every line of code being perfect.

Our policies:
| Table | select | insert | update | delete |
|-------|--------|--------|--------|--------|
| profiles | own | via trigger only | own | ❌ |
| preferences | own | own | own | ❌ |
| resumes | own | own | own | own |

### 6.5 Triggers: automatic actions in the database
```sql
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
```
When someone signs up, Supabase inserts into `auth.users`, and **our trigger automatically creates their `profiles` row** (copying the name from sign-up). The app never has to remember to do it.

`handle_new_user` is `security definer`: it runs with its *owner's* permissions (it has to write to `public.profiles` while running inside Supabase's auth process). `set search_path = ''` is a safety measure so it can't be tricked into using a wrong table with the same name.

The other trigger, `set_updated_at`, keeps `updated_at` current on every update.

### 6.6 Storage buckets and folder-based permissions
- A **bucket** is a top-level folder. Ours, `resumes`, is **private** (no public URLs), limited to **10 MB**, and **PDF/DOCX only**.
- Each user's files go under `resumes/{their-user-id}/…`.
- Storage files are rows in a table (`storage.objects`), so **RLS works there too**:
```sql
create policy "resumes bucket: read own files" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
```
`storage.foldername(name)[1]` is the first folder in the path, which must equal your user ID. So the browser can upload directly (fast, and doesn't go through our server), and still can't touch other people's files.

### 6.7 Migrations: version control for the database
- A **migration** is a SQL file with a timestamp in its name, e.g. `20261128000000_phase0_foundation.sql`.
- `pnpm db:push` applies any migrations the database hasn't seen yet. Supabase records which ones ran in `supabase_migrations.schema_migrations`.
- **Rules:** never edit a migration that has already been applied. To change something, write a **new** migration (e.g. `…_add_column_x.sql`). That keeps every environment (your laptop, production) identical.

### 6.8 Connection strings: direct vs pooler
| Type | Port | Use |
|------|------|-----|
| Direct (`db.xxx.supabase.co`) | 5432 | IPv6 only, so it often fails on home networks |
| **Session pooler** | 5432 | Long-lived connections. **We use it for migrations** (`DIRECT_URL`). |
| **Transaction pooler** | 6543 | Lots of short connections (serverless apps) (`DATABASE_URL`) |

A **pooler** (Supavisor) shares a small number of real database connections among many clients, because Postgres can only hold a limited number at once.

> Our website doesn't use these connection strings. It talks to Supabase over HTTPS through the Data API. They're only for the CLI and migrations.

---

## 7. Next.js concepts used

| Concept | Meaning | Example in our code |
|---------|---------|---------------------|
| **App Router** | Folders in `src/app` become URLs | `app/(app)/profile/page.tsx` → `/profile` |
| **Server Component** (default) | Runs only on the server; can read the database directly; sends HTML | `dashboard/page.tsx` fetches the profile |
| **Client Component** (`"use client"`) | Runs in the browser; can use state, clicks, animations | `auth-form.tsx`, every Motion component |
| **Layout** | Wraps pages and stays mounted between them | `(app)/layout.tsx`: sidebar + login guard |
| **Template** | Like a layout but **re-mounts** on every navigation, so it's good for entrance animations | `(auth)/template.tsx`, `(app)/template.tsx` |
| **Route group** `(name)` | Groups pages under one layout **without** changing the URL | `(auth)/login` → `/login` |
| **Middleware** | Runs before every request | redirects logged-out users |
| **Server Action** (`"use server"`) | A server function you can call from a button | `saveBasics()`, `processResume()` |
| **Route Handler** (`route.ts`) | A plain API endpoint (no UI) | `/auth/callback`, `/auth/signout` |
| **`revalidatePath`** | Tells Next to refresh cached pages after data changes | after saving the profile |
| **standalone output** | Builds a minimal self-contained server for Docker | `next.config.ts` |

**Rule of thumb:** fetch data in **server components**, handle interaction in **client components**, and save data through **server actions**.

---

## 8. How the main flows work

### Sign up
```
Signup form ──signUp()──► Supabase Auth ──insert──► auth.users ──trigger──► public.profiles row created
     │                         │
     │      (Confirm email ON) └──► email with link → /auth/callback → session cookie → /onboarding
     └── (Confirm email OFF) session returned immediately → router.push("/onboarding")
```

### Visiting a private page
```
GET /dashboard → middleware: getUser()
   ├─ no user          → redirect /login?next=/dashboard
   └─ user             → (app)/layout.tsx: load profile
                           ├─ onboarding_done = false → redirect /onboarding
                           └─ true                    → render dashboard
```

### Onboarding
```
Step 1 Basics      → saveBasics()       → profiles      (onboarding_step = 1)
Step 2 Priorities  → savePreferences()  → preferences   (onboarding_step = 2)
Step 3 Resume      → browser uploads file to Storage → processResume() → AI → resumes.parsed_json
                   → "Launch my autopilot" → completeOnboarding() → profiles.onboarding_done = true → /dashboard
```
`onboarding_step` is saved so a user who leaves halfway comes back to the right step.

---

## 9. AI resume parsing explained

File: [apps/web/src/lib/ai/parse-resume.ts](../../apps/web/src/lib/ai/parse-resume.ts)

1. **The browser uploads** the file to `resumes/{userId}/…` in Storage.
2. **The server action** `processResume()` checks the file (right folder, PDF/DOCX, under 10 MB), creates a `resumes` row with status `parsing`, and downloads the file.
3. **Prepare the input for Claude:**
   - **PDF** → sent as a `document` block (base64). Claude reads the text *and* the layout.
   - **DOCX** → Claude can't read Word files, so `mammoth` extracts the text first.
4. **Call Claude** with **structured outputs**:
   ```ts
   anthropic.messages.parse({
     model: "claude-opus-5-5",
     output_config: { effort: "low", format: zodOutputFormat(ResumeSchema) },
     ...
   })
   ```
   - `zodOutputFormat(ResumeSchema)` makes Claude return JSON in **exactly** our resume shape. No fragile text parsing.
   - `effort: "low"`: extraction is easy, so less "thinking" makes it faster and cheaper with the same quality. (In our test: 6.7 s, ~2,000 input / ~400 output tokens.)
   - The **system prompt** says "copy facts exactly, never invent", which is important for a job-application tool.
5. **Check the outcome:** `stop_reason === "refusal"` or `"max_tokens"`, or empty output → a friendly error is saved to `parse_error`.
6. **Success** → `parsed_json` is saved, the resume is marked `is_master = true` (a unique index allows only one master per user), and empty profile fields are filled in from the resume.

**Why the AI call happens on the server:** the API key must never reach the browser. The `server-only` import makes the build fail if someone accidentally imports this file into client code.

---

## 10. Animations and 3D explained

Library: **motion** (`import { motion, AnimatePresence } from "motion/react"`)

| Technique | How it works | Where |
|-----------|--------------|-------|
| `initial` / `animate` | Animate from the starting values to the final ones | almost everything |
| **Spring** transitions | Physics-based movement that feels natural | buttons, tabs, cards |
| `AnimatePresence` | Lets elements animate **out** before they're removed | rotating word, step cards, errors |
| `layoutId` | Two elements with the same ID **glide** into each other | sidebar active pill, login tabs, profile tabs |
| `variants` + `staggerChildren` | Children animate one after another | landing page, dashboard |
| `whileInView` | Animate when scrolled into view | landing "How it works" |
| `Reorder` | Drag-to-reorder lists | work-mode priority ranking |
| **3D**: `perspective` + `rotateX/rotateY` + `translateZ` | CSS 3D: perspective gives depth; translateZ pulls elements towards you | `TiltCard`, `Hero3D`, wizard flips |
| `useMotionValue` + `useSpring` + `useTransform` | Mouse position → smoothed rotation angles | `TiltCard` follows the mouse |
| `MotionConfig reducedMotion="user"` | Respects the OS "reduce motion" accessibility setting | `app/layout.tsx` |

**How TiltCard works:** the mouse position inside the card is converted to a number from 0 to 1. `useTransform` turns that into an angle (for example −10° to +10°), and `useSpring` smooths it. With `transformStyle: preserve-3d`, child elements with `translateZ(30px)` float above the card.

---

## 11. Environment variables and secrets

- **One file for the whole repo:** `.env.local` at the root. It's in `.gitignore`, so it's never committed.
- `.env.example` is the **template** (no real values) that tells other developers which variables exist.
- **`NEXT_PUBLIC_` prefix** = the value is copied into browser code. Use it only for non-secret values (Supabase URL, publishable key).
- **No prefix** = server only (e.g. `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).
- **How they're loaded:** the web app's scripts run `node --env-file-if-exists=../../.env.local …next dev`, so Node loads the root file before Next.js starts. In production (Docker on Hostinger), they'll come from the container's environment instead.

| Variable | Secret? | Used for |
|----------|---------|----------|
| NEXT_PUBLIC_SUPABASE_URL | no | connecting to Supabase |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | no | publishable key (RLS-limited) |
| SUPABASE_SERVICE_ROLE_KEY | **yes** | admin access (later phases) |
| DATABASE_URL / DIRECT_URL | **yes** (contains the DB password) | migrations |
| ANTHROPIC_API_KEY | **yes** | Claude API |
| NEXT_PUBLIC_APP_URL | no | building auth redirect links |
| NEXT_PUBLIC_GOOGLE_AUTH_ENABLED | no | showing the Google button |

> 🔐 Never paste secrets into chats, screenshots, GitHub issues or browser code. If one leaks, **revoke it** in the provider's dashboard and create a new one.

---

## 12. Git workflow

- Commit after each working milestone, using [Conventional Commits](https://www.conventionalcommits.org/) style:
  - `feat(web): …` = new feature · `fix: …` = bug fix · `chore: …` = setup/tooling · `docs: …` = documentation
- Before committing, check that no secrets are staged: `git status --short` (look for `.env.local`).
- `.gitattributes` forces **LF** line endings, so files behave the same on Windows and on the Linux server.
- Our commits so far:
  ```
  docs: initial JobPilot AI plan, phases and architecture
  chore: scaffold monorepo, shared schemas and phase 0 database migration
  feat(web): animated landing page, login/signup screens and Supabase auth
  feat(web): onboarding wizard, AI resume parsing, dashboard, profile editor and 3D UI
  docs: phase 0 learning notes
  ```

---

## 13. Problems we hit and fixes

Real debugging lessons from this phase:

| Problem | Cause | Fix | Lesson |
|---------|-------|-----|--------|
| `spawnSync … supabase.exe ENOENT` | The newer Supabase CLI ships as a Node script, not an `.exe` | `scripts/db.mjs` runs `node node_modules/supabase/dist/supabase.js` | Don't assume a file's location; look first |
| DB password could break the CLI command | Special characters get mangled by the Windows shell | Call the program directly, without a shell | Pass secrets as arguments, never through shell strings |
| `Module 'lucide-react' has no exported member 'Linkedin'` | The icon library removed brand logos | Used `PenLine` instead | Typecheck catches this before users do |
| `Cannot find module '@next/env'` | pnpm is strict: you can only import packages you list | (later removed the need for it) | pnpm prevents "phantom" dependencies |
| **Every page returned 500: "URL and Key are required"** | Env vars loaded inside `next.config.ts` never reached the **middleware**, which runs in a separate, stricter runtime | Load `.env.local` with Node's `--env-file` before Next starts | Config-time loading ≠ runtime availability. Test every runtime. |
| SDK helper uses `zod/v4` | The AI SDK's Zod helper imports `zod/v4` | Our schemas import from `"zod/v4"` too | Match the versions the libraries expect |
| `Top-level await is not supported with "cjs"` | Test script treated as an old CommonJS module | Renamed it to `.mts` (ES module) | `.mts` / `"type": "module"` = modern JS modules |
| Resume editor saved the *old* data | React state updates happen **later**, not immediately | Build the cleaned object, then save that object | Don't read state right after setting it |
| Open-redirect risk in `?next=` | `//evil.com` also starts with `/` | Also reject paths starting with `//` | Always validate redirect targets |

---

## 14. Commands cheat sheet

```bash
pnpm install               # install all dependencies (run after git pull)
pnpm dev                   # start the website at http://localhost:3000
pnpm build                 # production build (catches more errors than dev)
pnpm typecheck             # TypeScript check across all packages
pnpm lint                  # ESLint
pnpm db:push               # apply new SQL migrations to Supabase
pnpm db:status             # list applied migrations

pnpm --filter web add <pkg>              # add a library to the website
pnpm --filter @jobpilot/shared add <pkg> # add a library to the shared package

git status --short         # what changed (check that .env.local isn't listed!)
git add -A && git commit -m "feat: …"
git push
```

---

## 15. Glossary

| Term | Meaning |
|------|---------|
| **Monorepo** | One Git repo containing several apps and packages |
| **Workspace** | pnpm feature that links local packages together (`workspace:*`) |
| **Schema (Zod)** | A description of what valid data looks like, used to validate it |
| **Migration** | A versioned SQL file that changes the database structure |
| **RLS** | Row Level Security: Postgres rules about which rows each user can access |
| **Policy** | One RLS rule (`create policy …`) |
| **JWT** | Signed token proving who you are |
| **Session** | Your logged-in state (access token + refresh token) |
| **PKCE** | A secure way to complete login from an email or OAuth redirect |
| **Bucket** | A top-level folder in Supabase Storage |
| **Server Action** | A server function called from the browser |
| **Middleware** | Code that runs before every request |
| **Structured outputs** | Forcing the AI to reply in an exact JSON shape |
| **Effort** | How much the AI "thinks" (low → max). Lower is faster and cheaper. |
| **Spring animation** | Physics-based motion (stiffness, damping) instead of fixed timing |
| **Perspective / translateZ** | CSS 3D: depth, and moving things towards or away from you |

---

## 16. Check yourself

Try answering these without looking. If you can, you understand Phase 0.

1. Why can the **publishable** key safely be in the browser, but not the **secret** key?
2. User A somehow sends a query for user B's resume. Which exact line of SQL stops it?
3. What creates the `profiles` row when someone signs up?
4. Why does the browser upload the resume to Storage directly, instead of sending it through our server?
5. What does `zodOutputFormat(ResumeSchema)` guarantee?
6. What's the difference between a **layout** and a **template** in Next.js?
7. Why do we use `getUser()` and not `getSession()` on the server?
8. You need to add a `phone` column to `profiles`. What do you do? (Hint: never edit an old migration.)
9. Why did every page fail with a 500 error, and how was it fixed?
10. What does `layoutId` do in Motion?

<details>
<summary>Answers</summary>

1. The publishable key can only do what RLS allows for the logged-in user. The secret key **bypasses RLS** and could read every user's data.
2. The RLS policy `using ((select auth.uid()) = user_id)` on `public.resumes`.
3. The `on_auth_user_created` trigger → `handle_new_user()` function.
4. It's faster and saves server bandwidth, and Storage RLS still makes sure you can only write into your own `{userId}/` folder.
5. The AI's response is JSON that matches our resume schema exactly (or `parsed_output` is null and we show an error).
6. A layout stays mounted between pages. A template re-mounts on every navigation, so its entrance animation replays.
7. `getSession()` trusts the cookie as-is. `getUser()` verifies it with Supabase, so it can't be faked.
8. Create a new file `supabase/migrations/<timestamp>_add_phone_to_profiles.sql` with `alter table public.profiles add column phone text;`, then run `pnpm db:push`.
9. The middleware never received the env vars (they were loaded inside `next.config.ts`). Fixed by loading `.env.local` with `node --env-file` before Next.js starts.
10. It makes an element smoothly glide to a new position when another element with the same `layoutId` appears (for example, the sliding active-tab highlight).
</details>

---

## 17. Deployment: from laptop to the internet

### 17.1 The path a request takes
```
Your browser
   │  https://jobpilot.88.222.213.55.nip.io
   ▼
DNS (nip.io)  ── "that name means 88.222.213.55"
   ▼
Hostinger VPS, port 443
   ▼
Nginx (installed on the server, the "front desk" for ALL your sites)
   │  - holds the HTTPS certificate (from Let's Encrypt via certbot)
   │  - reads the domain name → finds our site file → forwards to 127.0.0.1:8170
   ▼
Docker container "jobpilot-web-1"  (Next.js on port 3000 inside, 8170 outside)
   ▼
Supabase + Claude API (over the internet)
```

### 17.2 Key concepts
| Concept | Plain explanation |
|---------|-------------------|
| **VPS** | A virtual computer you rent, running 24/7. Yours is shared by many of your apps. |
| **Docker image** | A sealed package: our compiled app + exactly Node 22 + nothing else. It runs the same everywhere. |
| **Container** | A running copy of an image (like a program started from an installer) |
| **Multi-stage Dockerfile** | Stage 1 installs packages, stage 2 compiles, stage 3 keeps only the result. The final image is small and contains no source code or dev tools. |
| **`output: "standalone"`** | Next.js builds a minimal server (`server.js`) with only the files it needs, which is perfect for Docker |
| **Build args vs runtime env** | `NEXT_PUBLIC_*` values are **baked in at build time** (they end up in browser JavaScript), so they're passed with `--build-arg`. Secrets like `ANTHROPIC_API_KEY` are read **at runtime** from `/opt/jobpilot/.env`, so they're never inside the image. |
| **docker compose** | A file describing how to run containers: image, port, env file, restart policy, memory limit |
| **`127.0.0.1:8170:3000`** | Port mapping: the container's port 3000 is exposed **only to the server itself** on 8170. Nobody on the internet can reach it directly; they must go through Nginx. |
| **Reverse proxy (Nginx)** | Receives all web traffic and forwards each domain to the right app. One Nginx serves all your sites. |
| **DNS A record** | Maps a name to an IP address (`jobpilot.datallmai.com → 88.222.213.55`) |
| **nip.io** | Free service where the IP is inside the name, so no DNS setup is needed. Good for testing. |
| **HTTPS / TLS certificate** | Encrypts traffic and proves the site's identity. **Let's Encrypt** issues free 90-day certificates, and **certbot** gets, installs and auto-renews them. |
| **Health check** (`/api/health`) | A tiny URL that answers `{"status":"ok"}`, so Docker and scripts can tell if the app is alive |
| **CI (GitHub Actions)** | Robots that run typecheck, lint, build and a Docker smoke test on every push, so broken code is caught before it reaches the server |

### 17.3 What we did, step by step
1. **Dockerfile** ([apps/web/Dockerfile](../../apps/web/Dockerfile)): a 3-stage build, run as a non-root user, with a health check.
2. **`.dockerignore`**: keeps `.env.local`, `node_modules` and `.git` out of the image. Secrets must never be inside an image.
3. **CI** ([.github/workflows/ci.yml](../../.github/workflows/ci.yml)): every push builds the image on GitHub's machines and tests that it starts.
4. **Inspected the server before changing anything** (`docker ps`, `ss -ltnp`, `ls /etc/nginx/sites-enabled`). That's how we learned Nginx already owned ports 80/443, so we followed the server's existing conventions instead of adding Caddy.
5. On the server:
   - `git clone` into `/opt/jobpilot/src`
   - created `/opt/jobpilot/.env` + `chmod 600` (only root can read it)
   - `docker build` in the background (`nohup … &`) with a log file, after the web console dropped the first attempt
   - `docker compose up -d` → health check OK
   - Nginx site file → `nginx -t` (test) → `systemctl reload nginx` (gentle reload, other sites unaffected)
   - `certbot --nginx` → HTTPS

**Updating later:** `bash /opt/jobpilot/src/infra/scripts/redeploy.sh` (pull → build → restart → health check).

### 17.4 Deployment problems we hit
| Problem | Cause | Fix | Lesson |
|---------|-------|-----|--------|
| Local Docker build hung on trivial steps | Docker Desktop on the laptop was overloaded (another project's stack running) | Verified the image in GitHub CI instead | Use clean CI machines as the source of truth |
| My first plan added Caddy on 80/443 | Assumed an empty server | Inspected first; the server already had host Nginx | **Look before you change a shared server** |
| `ufw enable` in the original guide | Would have blocked other apps' public ports | Removed from the guide | Firewall changes on shared servers need care |
| `keepalive ping timeout` during build | The browser web console dropped the connection | `nohup … &` + `--progress=plain` + a log file | Long jobs belong in the background |
| `â†’` and invisible BOMs in files | Windows PowerShell 5.1 encoding quirks | Rewrote the files; edit with proper tools | Encoding bugs are invisible until something breaks |
| Wanted `jobpilot.ai` / `jobpilot.platform.ai` | Already owned by others; a subdomain needs its parent domain | Used free `nip.io` now, `jobpilot.datallmai.com` later | You can only create subdomains of domains you own |

### 17.5 Check yourself (deployment)
11. Why does the container listen on `127.0.0.1:8170` and not `0.0.0.0:8170`?
12. Why is `NEXT_PUBLIC_SUPABASE_URL` a build argument, but `ANTHROPIC_API_KEY` isn't?
13. What does `nginx -t && systemctl reload nginx` protect you from?
14. What would happen to your other sites if we had run `ufw enable` allowing only 22/80/443?

<details>
<summary>Answers</summary>

11. `127.0.0.1` means only the server itself can connect, so all public traffic must pass through Nginx (with HTTPS and headers). `0.0.0.0` would expose the raw app to the whole internet.
12. `NEXT_PUBLIC_*` values are copied into browser JavaScript **when the app is compiled**. The API key is a secret read by the server **at runtime** from `.env`, so it never ends up in the image or the browser.
13. Reloading a broken config. `-t` tests first, and `&&` only reloads if the test passed, so a typo can't take down all your sites.
14. Apps reached directly on public ports (3000, 4000, 8080, 8123…) would become unreachable.
</details>

---

**Next:** [Phase 1: Connectors Hub](../PHASES.md#phase-1-connectors-hub--2-weeks), connecting Gmail, LinkedIn and Apollo with encrypted token storage.

---

## 18. Know your tools: theory of every library used in Phase 0

> Supabase is covered in depth in [section 6](#6-supabase-theory) and Next.js in [section 7](#7-nextjs-concepts-used). Here is the rest.

### 18.1 pnpm + workspaces
- **What:** a package manager (like npm) that stores each library version **once** on disk and links it into projects, which makes installs fast and small.
- **Workspaces:** `pnpm-workspace.yaml` lists the folders (`apps/*`, `packages/*`) that are separate packages in one repo. `"@jobpilot/shared": "workspace:*"` means "use the local package, not one from the internet".
- **Strictness:** a package can only import what it lists in its own `package.json`. That's why the Dockerfile copies every `packages/*/package.json` and why we had to add dependencies explicitly. This prevents "works on my machine" bugs.
- **Lockfile** (`pnpm-lock.yaml`): records exact versions, so CI, Docker and your laptop install identical code (`--frozen-lockfile` refuses to change it).
- Docs: https://pnpm.io/workspaces

### 18.2 TypeScript
- **What:** JavaScript plus **types**. The compiler (`tsc`) checks that you use values correctly *before* running anything.
- **Why it matters here:** the same `Resume` type flows from the AI parser → database → forms → PDF. If one place changes shape, `pnpm typecheck` lists every place that breaks.
- `--noEmit`: type-check only; Next.js does the real compiling.
- Docs: https://www.typescriptlang.org/docs/

### 18.3 Zod (schemas and validation)
- **What:** describes the *shape* of data and checks real data against it at runtime (TypeScript types disappear when code runs; Zod checks remain).
- **Core API:** `z.object({...})`, `z.string()`, `.nullable()`, `.optional()`, `.describe("…")`, `schema.safeParse(data)` → `{ success, data | error }`, and `z.infer<typeof schema>` to get the TypeScript type for free.
- **How JobPilot uses it:**
  1. **Validating form input** in server actions (never trust the browser).
  2. **Defining AI output**: `zodOutputFormat(ResumeSchema)` turns the schema into JSON Schema so Claude must answer in that exact shape.
- **Gotcha:** the Anthropic SDK helper imports `zod/v4`, so our schemas import from `"zod/v4"` too.
- Docs: https://zod.dev

### 18.4 Tailwind CSS v4
- **What:** style by composing small utility classes in your markup (`rounded-xl px-4 bg-brand-600`) instead of writing CSS files.
- **v4 specifics:** configured *in CSS* with `@theme { --color-brand-600: … }`, and those variables become classes like `bg-brand-600`. There's no `tailwind.config.js`.
- **`cn()` helper** (`clsx` + `tailwind-merge`): combines classes conditionally and lets later classes win (`cn("p-2", big && "p-4")`).
- Docs: https://tailwindcss.com/docs

### 18.5 Motion (Framer Motion)
Covered in [section 10](#10-animations-and-3d-explained). The key ideas: `initial`/`animate`/`exit`, springs, `AnimatePresence`, `layoutId`, variants + stagger, and motion values (`useMotionValue` → `useTransform` → `useSpring`) for 3D tilt.

### 18.6 Anthropic SDK and the Claude Messages API
- **What:** the official TypeScript client for Claude. Everything goes through one endpoint, **`POST /v1/messages`**.
- **A request contains:** `model` (we use `claude-opus-5-5`), `max_tokens` (an output cap), `system` (instructions), and `messages` (the conversation). Content can be text, **documents** (PDFs, base64) or images.
- **Tokens:** models read and write in *tokens* (about ¾ of a word). You pay per input and output token, and every response reports `usage.input_tokens` / `output_tokens`.
- **Effort:** `output_config.effort` (`low` → `max`) controls how much the model thinks. Lower is faster and cheaper; we use `low` for simple extraction.
- **Structured outputs:** `client.messages.parse({ output_config: { format: zodOutputFormat(Schema) } })` returns `parsed_output`, already validated.
- **Stop reasons:** always check `stop_reason`: `end_turn` (normal), `max_tokens` (cut off), `refusal` (declined).
- **Security:** the API key lives only in server env vars, and files that use it import `server-only`.
- Docs: https://platform.claude.com/docs

### 18.7 mammoth
- **What:** reads `.docx` (Word) files and extracts their text.
- **Why:** Claude can read PDFs directly, but not Word files, so we convert DOCX to text first.
- Listed in `serverExternalPackages` so Next.js loads it as a normal Node package.
- Docs: https://github.com/mwilliamson/mammoth.js

### 18.8 Docker, Nginx, certbot
Covered in [section 17](#17-deployment-from-laptop-to-the-internet).
