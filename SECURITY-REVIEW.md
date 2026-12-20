# Security review — 2026-12-20

## Scope

Reviewed the supplied archive's Express API, persistence, admin API/UI, Lua bootstrap and obfuscator, key handling, rate limits, and deployment setup. This is a source review plus local smoke tests, not a penetration test and not a Vercel production deployment.

## Findings fixed in this revision

| Severity | Finding | Change |
|---|---|---|
| High | JSON files and an in-memory session map do not survive Vercel function restarts or cross-instance requests. | Added PostgreSQL-backed state for keys, payloads, audit, and sessions. Session SHA advancement is serialized and compared inside a DB transaction. Vercel fails closed without `DATABASE_URL`. |
| High | The client HMAC salt was embedded in the publicly downloadable bootstrap, so it could be recovered; the signature offered false integrity assurance. | Removed the exposed salt and the client HMAC check. HTTPS protects transport; the server keeps short-lived session state. No claim is made that a client-controlled runtime is tamper-proof. |
| Medium | The public `/loader/:file` route exposed the unprocessed client source. | Removed the raw-source route; the generated bootstrap is still public and reversible by design. |
| Medium | Per-process rate limits reset across serverless instances. | Added shared PostgreSQL-backed rate-limit counters for Vercel mode. Local file mode is explicitly development-only. |
| Medium | `/health` disclosed session count, default payload name, and guard configuration. | Reduced the response to service status, version, and timestamp. |
| Medium | Admin key listings returned stored key hashes and relatively informative hints. | Removed hashes from API responses and masked key hints to the final three characters. Generated user keys now contain 128 random bits; custom keys must be 16+ characters. |
| Medium | IP allowlisting trusted the raw first `X-Forwarded-For` item. | Allowlisting now uses Express's `req.ip` under the configured trusted proxy. |
| Medium | Admin page used inline JavaScript and an inline event handler under `unsafe-inline` CSP. | Moved UI logic to a same-origin JS file, removed the inline handler, and restricted `script-src` to `'self'`. |

## Obfuscation assessment

**Rating: weak-to-moderate friction; not a confidentiality control.** The custom routine XOR-encodes a source string, but the output contains both the decoder and XOR key. Anyone can recover it statically or hook the runtime loader. Chunking delays seeing the full payload but a valid client receives the complete code over the session. A stronger obfuscator can increase reverse-engineering cost, but cannot make client-executed source secret. Sensitive decisions/data must remain on a server.

## Remaining risks / deployment requirements

- A user can spoof the client-supplied HWID. Treat device binding as a rate/abuse deterrent, not hardware attestation.
- A person controlling a licensed client can dump the payload after authorization, patch checks, or replay the code after extraction. Server-side licensing can revoke future access but cannot claw back delivered code.
- Configure `DATABASE_URL`, `KEY_PEPPER`, `HWID_PEPPER`, `ADMIN_SESSION_SECRET`, and `ADMIN_KEY_SHA256` in every Vercel environment; use unique random values and preserve them across deploys. Rotating peppers/session secret invalidates existing keys or active sessions.
- Keep PostgreSQL backups. The JSONB single-row state design is serial and intended for a small service; move to normalized tables before high concurrency/large payload volumes.
- The supplied project was not deployed because no Vercel project access or database credentials were provided.

## Verification performed

- `npm run check` — passed (Node syntax checks).
- `npm audit --omit=dev` — 0 reported vulnerabilities.
- Local smoke test — admin login, key creation, license initialization, chunk streaming, removal of raw loader-source access, and admin page/CSP delivery all passed.
- Vercel fail-closed check — without `DATABASE_URL`, the app returns HTTP 503 instead of falling back to ephemeral disk.
- PostgreSQL/Vercel integration — configuration and code path reviewed, but not exercised against a live database; configure credentials and perform a deployment smoke test before production use.
