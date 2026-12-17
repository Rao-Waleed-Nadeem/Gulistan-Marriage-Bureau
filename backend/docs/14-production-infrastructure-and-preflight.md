# 14. Production Infrastructure, Environment Separation & Preflight (`T-050`)

**Status:** LIVE PRODUCTION INFRASTRUCTURE & CONFIGURATION VERIFIED (`DONE`)  
**Date:** 2026-12-18  
**Task:** `T-050` (Prepare and verify production infrastructure/configuration)  

---

## 0. Verified Live Production Evidence (`T-050`, 2026-12-18)

Executed against the owner-provisioned \$0 free-tier production stack (`Vercel Hobby` + separate `Supabase Free` project `fhcqmyqlpawnhpbjuhsf`, isolated from staging `kxcyqmoaoitgypsikhlu`):

| Verification Gate | Observed Live Result |
|---|---|
| **Strict Preflight (`production-preflight.js --strict-prod`)** | **`readyForProduction: true`**, `prodProjectRef: "fhcqmyqlpawnhpbjuhsf"` (separate from staging `kxcyqmoaoitgypsikhlu`), `hosting.valid: true`, `bundle.clean: true`, `blockers: []` |
| **Vercel HTTPS & Security Headers (`PRODUCTION_APP_URL`)** | **`HTTP 200`**, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy` present |
| **Production Migrations (`00001`–`00021`)** | **`21 / 21` `APPLIED`** atomically via `deploy-migrations.js --live` on `aws-1-eu-west-1.pooler.supabase.com:5432` (`pendingCount: 0` verified via `--verify-only`) |
| **Private Photo Storage (`candidate-photos`)** | Bucket `candidate-photos` provisioned with **`public: false`** (`HTTP 200`) |
| **Live Production Smoke Probe (`smoke-test.js`)** | **`passed: true`**, `isSimulated: false`, `liveProbe: { attempted: true, success: true, error: null }` (`2802 ms`) |
| **Gitignore & Secret Hygiene** | `backend/.env.production.local` explicitly ignored in `.gitignore`; `0` `.env` secret files tracked or exposed in `frontend/dist/` |

---

## 1. Environment Separation Matrix

| Environment | Purpose | `VITE_APP_ENV` / `NODE_ENV` | `VITE_USE_MOCK_DATA` | Supabase Project |
|---|---|---|---|---|
| **Development** | Local developer/demo exploration | `development` | `true` (safe synthetic demo) | None or local Supabase |
| **Staging** | Isolated pre-release verification (`T-043`–`T-049`) | `staging` | `false` (fail-closed) | Owner-provisioned staging project |
| **Production** | Live customer/bureau operations | `production` | `false` (strictly forbidden) | **Separate** owner-provisioned production project (pending) |

`backend/scripts/production-preflight.js` (`npm --prefix backend run preflight:prod`) enforces that production project refs and `DATABASE_URL` never collide with staging, rejects placeholder/HTTP values, and fails closed (`--strict-prod`) when owner production credentials are absent.

---

## 2. Hosting, Security Headers & TLS (`frontend/vercel.json`)

- **SPA Routing:** Rewrites `/(.*)` to `/index.html` while preserving `/assets/*` and `/frames/*` (`Cache-Control: public, max-age=31536000, immutable`) and `/index.html` (`Cache-Control: no-store, max-age=0`).
- **Security Headers:**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
  - `Content-Security-Policy`: restricts `connect-src`/`img-src` to `'self'` + `https://*.supabase.co`, `font-src` to `'self'` + `https://fonts.gstatic.com`, and `frame-ancestors 'none'`.

---

## 3. Secret Inventory & Safe Storage Destinations

| Variable Name | Scope | Safe Storage Destination |
|---|---|---|
| `VITE_APP_ENV` (`production`) | Frontend build | Hosting platform env (`Production` scope) |
| `VITE_USE_MOCK_DATA` (`false`) | Frontend build | Hosting platform env (`Production` scope) |
| `VITE_SUPABASE_URL` | Frontend build (public URL) | Hosting platform env + GitHub Environment secret |
| `VITE_SUPABASE_ANON_KEY` | Frontend build (public RLS key) | Hosting platform env + GitHub Environment secret |
| `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY` | **Server/CLI only (NEVER `VITE_*`)** | Secure CI/server secret manager only |
| `PRODUCTION_DATABASE_URL` | **Server/CLI migrations only (NEVER `VITE_*`)** | Secure CI/server secret manager only |
| `PRODUCTION_APP_URL` | Canonical HTTPS domain | Hosting platform env + Supabase Auth Site URL |

---

## 4. Auth Redirects, SMTP, Rate Limits, Backup & Rollback Checklist

- **Supabase Auth (Production):**
  - Disable public self-signup (`enable_signup = false`) for unverified accounts per `supabase/config.toml`; magic-link / OTP login only for registered accounts.
  - Set `Site URL` to `https://<production-domain>` and `Additional Redirect URLs` strictly to `https://<production-domain>/**` (no wildcard `*` or staging/localhost origins).
  - Configure owner-controlled custom SMTP with SPF/DKIM/DMARC before public launch.
- **Database & Storage:**
  - Apply `backend/migrations/00001`–`00021` via `npm --prefix backend run deploy:migrations:live` after `deploy:migrations:verify`.
  - Confirm private `candidate-photos` bucket (`public = false`) and daily automated backups / PITR per [13-backup-restore-drill.md](13-backup-restore-drill.md).
  - Rollback: redeploy previous verified Git commit SHA on Vercel and restore DB snapshot via `restore-drill.js` runbook if a release regression occurs.

---

## 5. Itemized Owner Blockers for Live Production Verification

Live production verification (`T-050` Criterion 6) **cannot** be completed by Antigravity until the owner completes these manual items (also tracked in [09-MANUAL-OWNER-ACTIONS.md](refactor/09-MANUAL-OWNER-ACTIONS.md)):
1. Provision the separate **production Supabase project** (`me-central-1` or `ap-southeast-1`) and configure billing/plan + daily backups/PITR.
2. Provision the **production hosting project** (Vercel/equivalent) + **custom domain / DNS / HTTPS**.
3. Configure **production Auth SMTP** + `Site URL` + `Redirect URLs`.
4. Supply `PRODUCTION_SUPABASE_URL`, `PRODUCTION_SUPABASE_ANON_KEY`, `PRODUCTION_SUPABASE_SERVICE_ROLE_KEY`, `PRODUCTION_DATABASE_URL`, and `PRODUCTION_APP_URL` via GitHub/hosting secret settings (never in chat or Git).
