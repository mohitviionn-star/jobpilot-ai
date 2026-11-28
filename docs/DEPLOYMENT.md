# Deployment: Hostinger VPS

## Which Hostinger plan?
| Plan type | Works? | Why |
|-----------|--------|-----|
| Shared / Web hosting | ❌ | No long-running Node workers, Redis or Chromium |
| Hostinger Node.js web app hosting | ⚠️ web only | Could host `apps/web`, but not the worker or the PDF renderer |
| **KVM VPS (recommended: KVM 2 or higher, 2 vCPU / 8 GB RAM)** | ✅ | Full Docker: web, worker, Redis, MCP servers, Chromium |

**Supabase stays on Supabase Cloud** (managed Postgres, Auth and Storage). Only our app containers run on the VPS.

## Containers (`infra/docker-compose.yml`)
| Service | Image | Port |
|---------|-------|------|
| `caddy` | caddy:2 | 80/443 (public, automatic HTTPS) |
| `web` | ghcr.io/<you>/jobpilot-web | 3000 (internal) |
| `worker` | ghcr.io/<you>/jobpilot-worker (includes Playwright Chromium) | none |
| `mcp` | ghcr.io/<you>/jobpilot-mcp (all MCP servers in one process at the start) | 4000 (internal only) |
| `redis` | redis:7-alpine with AOF persistence | 6379 (internal only) |

## One-time server setup
1. Hostinger hPanel → VPS → OS: **Ubuntu 24.04 with Docker** template
2. Point DNS: `A app.yourdomain.com → VPS IP`
3. SSH in:
   ```bash
   adduser deploy && usermod -aG docker deploy
   ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
   mkdir -p /opt/jobpilot && chown deploy /opt/jobpilot
   ```
4. Copy `infra/docker-compose.yml`, `infra/Caddyfile` and `.env` to `/opt/jobpilot`
5. `docker compose up -d`

## CI/CD (GitHub Actions)
On push to `main`:
1. Lint, typecheck and test
2. Build `web`, `worker` and `mcp` images and push them to GHCR
3. Run `supabase db push` (migrations)
4. SSH to the VPS: `cd /opt/jobpilot && docker compose pull && docker compose up -d`

Secrets go in GitHub → Settings → Secrets: `VPS_HOST`, `VPS_SSH_KEY`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.

## Caddyfile
```
app.yourdomain.com {
  reverse_proxy web:3000
}
```

## Operations
- **Backups:** Supabase daily backups (Pro plan) plus weekly Hostinger VPS snapshots
- **Logs:** `docker compose logs -f worker`, and Sentry for errors
- **Scaling path:** add more `worker` replicas (`docker compose up -d --scale worker=3`), then move Redis to a managed service, then add a second VPS
- **OAuth redirect URIs** must use `https://app.yourdomain.com/api/connect/{provider}/callback`
