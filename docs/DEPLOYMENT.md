# Deployment: Hostinger VPS

## Which Hostinger plan?
| Plan type | Works? | Why |
|-----------|--------|-----|
| Shared / Web hosting | ❌ | No long-running Node workers, Redis or Chromium |
| Hostinger Node.js web app hosting | ⚠️ web only | Could host `apps/web`, but not the Phase 3+ worker or the PDF renderer |
| **KVM VPS (recommended: KVM 2 or higher, 2 vCPU / 8 GB RAM)** | ✅ | Full Docker: web, worker, Redis, MCP servers, Chromium |

**Supabase stays on Supabase Cloud.** Only our app containers run on the VPS.

## What's in the repo
| File | Purpose |
|------|---------|
| [apps/web/Dockerfile](../apps/web/Dockerfile) | Multi-stage production image (built from the repo root) |
| [.dockerignore](../.dockerignore) | Keeps secrets and `node_modules` out of the image |
| [infra/docker-compose.yml](../infra/docker-compose.yml) | `web` on `127.0.0.1:8170` (Redis is added in Phase 3) |
| [infra/nginx/jobpilot.conf](../infra/nginx/jobpilot.conf) | Nginx site for `jobpilot.datallmai.com` on the shared VPS (host Nginx owns 80/443 for all apps) |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | Typecheck, lint, build, then build the Docker image and smoke-test it, on every push/PR |
| [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) | Migrations → build image → push to GHCR → restart on VPS (off until `DEPLOY_ENABLED=true`) |
| `/api/health` | Health check used by Docker and uptime monitors |

## Test the production image locally
```bash
docker build -f apps/web/Dockerfile -t jobpilot-web:local \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_... \
  --build-arg NEXT_PUBLIC_APP_URL=http://localhost:3001 .
docker run --rm -p 3001:3000 --env-file .env.local jobpilot-web:local
# open http://localhost:3001
```
(CI does the same build and smoke test on every push, so a local Docker isn't required.)

## Our setup
- **Domain:** `jobpilot.datallmai.com` (free subdomain of `datallmai.com`, DNS at GoDaddy). **Temporary:** `jobpilot.88.222.213.55.nip.io` (works with no DNS setup)
- **VPS:** `srv1280455.hstgr.cloud`, KVM 4 (4 vCPU / 16 GB), **Mumbai**, Ubuntu 24.04, Docker, IP `88.222.213.55`
- The VPS is **shared with other apps**:
  - **Host Nginx** (not in Docker) owns ports 80/443 and proxies each domain to an app on `127.0.0.1:<port>`. Site files live in `/etc/nginx/sites-available/<domain>`.
  - App folders live in `/opt/<app>`. JobPilot: **`/opt/jobpilot`**, port **`127.0.0.1:8170`**.
  - ⚠️ Do **not** run `ufw enable` or install another proxy on 80/443. Other apps depend on the current setup.

## ✅ Current status (2026-11-28)
**Live at https://jobpilot.88.222.213.55.nip.io**: built on the VPS from the Git clone in `/opt/jobpilot/src`, running as `jobpilot-web-1` on `127.0.0.1:8170`, with an HTTPS certificate from certbot.

### Update the live site after pushing new code (current method)
```bash
bash /opt/jobpilot/src/infra/scripts/redeploy.sh
```
It pulls the latest code, rebuilds the image, restarts the container and runs a health check. If a database migration was added, also run `pnpm db:push` locally first.

### Switching to `jobpilot.datallmai.com` later
1. GoDaddy DNS: `A jobpilot → 88.222.213.55`
2. Server: `certbot --nginx -d jobpilot.datallmai.com` (the Nginx file already accepts this name)
3. Server `.env`: `NEXT_PUBLIC_APP_URL=https://jobpilot.datallmai.com`, then `bash /opt/jobpilot/src/infra/scripts/redeploy.sh`
4. Supabase → Authentication → URL Configuration: add `https://jobpilot.datallmai.com/**` and set it as the Site URL

## One-time VPS setup (reference: already done)
1. **DNS** (wherever `datallmai.com` is managed): `A jobpilot → 88.222.213.55`.
2. **SSH in** (`ssh root@88.222.213.55`), then:
   ```bash
   mkdir -p /opt/jobpilot
   ```
3. **Copy** `infra/docker-compose.yml` to `/opt/jobpilot/docker-compose.yml`.
4. **Create `/opt/jobpilot/.env`** (`chmod 600`) with the production values (same names as `.env.example`), including
   `NEXT_PUBLIC_APP_URL=https://jobpilot.datallmai.com`.
5. **Nginx site:** copy `infra/nginx/jobpilot.conf` to `/etc/nginx/sites-available/jobpilot.datallmai.com`, then:
   ```bash
   ln -s /etc/nginx/sites-available/jobpilot.datallmai.com /etc/nginx/sites-enabled/
   nginx -t && systemctl reload nginx          # nginx -t checks the config first: never reload a broken config
   certbot --nginx -d jobpilot.datallmai.com   # free HTTPS certificate + auto-renewal
   ```
6. **Let the VPS pull private images:** create a GitHub token (classic, `read:packages` scope) for `mohitviionn-star`, then
   `docker login ghcr.io -u mohitviionn-star` (paste the token as the password).
7. **SSH key for GitHub Actions:** `ssh-keygen -t ed25519 -f ~/gha_jobpilot -N ""`, append `~/gha_jobpilot.pub` to `/root/.ssh/authorized_keys`, and put the private key in the `VPS_SSH_KEY` secret. Then delete the private key file from the server.

## Later: automatic deploy from GitHub (optional upgrade)
Instead of running `redeploy.sh` by hand, GitHub Actions can build and deploy on every push. It needs steps 6–7 above plus these settings.

### Turn on auto-deploy (GitHub → repo → Settings → Secrets and variables → Actions)
| Type | Name | Value |
|------|------|-------|
| Variable | `DEPLOY_ENABLED` | `true` |
| Variable | `APP_URL` | `https://jobpilot.datallmai.com` |
| Variable | `NEXT_PUBLIC_SUPABASE_URL` | your Supabase URL |
| Variable | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable key |
| Secret | `VPS_HOST` | `88.222.213.55` |
| Secret | `VPS_USER` | `root` |
| Secret | `VPS_SSH_KEY` | contents of `gha_jobpilot` (private key) |
| Secret | `SUPABASE_DB_URL` | session pooler URL (with password) |

After that, every push to `main` goes **CI → migrations → image build → VPS restart**.

## Supabase settings for production
Authentication → URL Configuration:
- **Site URL:** the live address (currently `https://jobpilot.88.222.213.55.nip.io`, later `https://jobpilot.datallmai.com`)
- **Redirect URLs:** EVERY address the app runs on, each with `/**`:
  `http://localhost:3000/**`, `https://jobpilot.88.222.213.55.nip.io/**` (and `https://jobpilot.datallmai.com/**` when it's live)

> ⚠️ If an address is missing from Redirect URLs, Supabase **silently** sends email-link logins to the Site URL instead.
> That's why live magic links once pointed at `localhost:3000`. Email links are fixed when the email is sent,
> so request a fresh email after changing these settings.

## Per-environment checklist (new domain or server)
1. Supabase Redirect URLs + Site URL (above)
2. LinkedIn app → Auth → redirect URL `https://<domain>/api/connect/linkedin/callback`
3. Google client → redirect URI `https://<domain>/api/connect/gmail/callback` (when Gmail is configured)
4. Server `.env`: `NEXT_PUBLIC_APP_URL=https://<domain>`, then `redeploy.sh` (it's baked in at build time)

## Operations
- **Logs:** `cd /opt/jobpilot && docker compose logs -f web`
- **Restart:** `docker compose restart web`
- **Roll back:** `IMAGE_TAG=<older-commit-sha> docker compose up -d`
- **Backups:** Supabase daily backups (Pro plan) plus weekly Hostinger VPS snapshots
- **Scaling path:** more `worker` replicas (Phase 3+), then managed Redis, then a second VPS
