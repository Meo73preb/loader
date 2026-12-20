# HashLab — Vercel + PostgreSQL

HashLab is an Express/Node service for issuing and checking licenses, serving Lua payloads, and managing keys through `/admin`. This revision adds a Vercel Functions entry point and moves mutable state (keys, payload text, audit entries, sessions, and distributed rate-limit counters) into PostgreSQL. The included local mode still uses `data/db.json` for development only.

> **This is not DRM.** A client that runs code can inspect, copy, hook, or modify it. Obfuscation only raises the effort required to read source; it does not keep source, a key, or a client-side check secret. Never put valuable server credentials in Lua.

## Deploy to Vercel

### 1. Create persistent PostgreSQL

Create a Neon PostgreSQL database (or another PostgreSQL service reachable from Vercel) and copy its pooled connection string. Set `DATABASE_URL` in Vercel for Production, Preview, and Development as appropriate. HashLab stores its state in one JSONB row guarded by a transaction lock; it is simple and durable for a small installation, but is not intended for high-throughput or large multi-tenant workloads.

### 2. Create secrets locally

Run from this project directory; keep the output in a password manager and do not commit it:

```bash
node tools/new-admin.js
openssl rand -hex 32  # KEY_PEPPER
openssl rand -hex 32  # HWID_PEPPER
openssl rand -hex 32  # ADMIN_SESSION_SECRET
```

Add these values to Vercel → Project → Settings → Environment Variables:

- `DATABASE_URL` — PostgreSQL connection string (use a pooled URL where offered)
- `KEY_PEPPER` — random 32-byte hex value
- `HWID_PEPPER` — a different random 32-byte hex value
- `ADMIN_SESSION_SECRET` — another random 32-byte hex value
- `ADMIN_KEY_SHA256` — hash printed by `node tools/new-admin.js`
- `REQUIRE_ENV_SECRETS=1`
- `PUBLIC_URL=https://your-project.vercel.app` (recommended; otherwise Vercel's deployment URL is used)

Vercel mode intentionally refuses to use auto-generated file secrets or local JSON persistence. Missing required secrets cause initialization to fail rather than silently generating a different admin identity on another function instance. Do not use `NEXT_PUBLIC_` for any secret.

### 3. Deploy and verify

Import the repository into Vercel and deploy with the default Node build. `vercel.json` routes all paths through `api/index.js`; the function bundles the admin page, Lua client files, and sample payload.

Check:

- `https://your-project.vercel.app/health` — returns a minimal health response and `storage: postgres`
- `https://your-project.vercel.app/admin` — log in with the raw admin key from the local generator (only its SHA-256 is stored)
- Create a user key and upload your own Lua payload in Admin. Leave the custom-key field empty to generate a random 128-bit key; custom keys must be at least 16 characters.
- Use a client snippet like this, replacing the domain with your Vercel project URL:

```lua
getgenv().HashLabKey = ([[ PASTE_USER_KEY_HERE ]]):gsub("%s+", "")
loadstring(game:HttpGet("https://your-project.vercel.app/loader/bootstrap"))()
```

The first request initializes the `hashlab_state` and `hashlab_rate_limits` tables and migrates the bundled `payloads/example.lua` into PostgreSQL if that payload is not already present. Do not enable `SEED_DEMO_KEY` in production.

## Local development

```bash
npm ci
cp .env.example .env
npm start
```

Without `DATABASE_URL`, local development uses `data/db.json` and `payloads/`. Secrets may be auto-generated for local testing. To exercise the PostgreSQL path locally, set `DATABASE_URL` and all required environment secrets before starting. `npm run check` validates JavaScript syntax; `npm audit` checks dependency advisories.

## What changed in this security/deployment pass

- Added a Vercel function entry point and route rewrite; persistent data is now PostgreSQL-backed on Vercel. Sessions are persisted and chunk advancement is compare-and-update within a DB transaction, so requests can land on different function instances.
- Added PostgreSQL-backed shared rate limits for API and admin endpoints. Local file mode retains in-memory rate limits and is not a production setup.
- Vercel requires stable secrets from environment variables. It no longer relies on ephemeral files or auto-generated admin credentials.
- Removed the public `/loader/:file` source-file endpoint. Only the generated bootstrap endpoint remains public.
- Removed the client-delivered HMAC “signature” check. The previous HMAC key was embedded in the public bootstrap, so anyone could recover it; it was not a trustworthy secret or a security boundary. HTTPS protects transport; the short-lived session and rolling server state remain server-side controls.
- `/health` no longer exposes payload names, session counts, or guard internals. Admin responses no longer expose stored key hashes or most of the key hint.
- Admin IP allowlisting uses Express's trusted-proxy-derived `req.ip`, not the first raw `X-Forwarded-For` value.

## Security limits and operational notes

- The custom Lua obfuscator uses reversible encoding: decoder, key bytes, and encrypted content are all delivered together. It is **not encryption** and cannot prevent extraction. A determined client owner can dump the decoded bootstrap or payload from memory. The most reliable way to protect valuable logic is to keep it on a server you control and expose a narrow API.
- User keys and HWIDs are peppered and hashed before storage. Admin keys are stored as SHA-256 hashes. Keep the three peppers/session secrets stable; rotating them invalidates existing user keys or admin sessions as applicable.
- The client submits the license key and a device fingerprint to the API. A client-controlled HWID can be spoofed; device binding is a deterrent, not proof of hardware identity.
- PostgreSQL JSONB state is serialized through one row lock. Back up the database. For larger scale, normalize keys/payloads/sessions into separate tables and use a dedicated shared rate-limit service.
- Vercel deployments are not performed by this workspace. Configure the Vercel project and environment variables, then deploy from your account.

## API

Public endpoints: `GET /health`, `GET /loader/bootstrap`, `POST /api/init`, `POST /api/stream`.
Admin endpoints are under `/admin/api` and require the short-lived Bearer token obtained from `POST /admin/api/login`. The detailed request shapes are in [`docs/API.md`](docs/API.md).
