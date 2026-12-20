# HashLab API (Vercel revision)

All API paths are served by the Vercel Node.js Function and use PostgreSQL-backed state when `DATABASE_URL` is configured. Responses containing sessions, tokens, or payloads are marked `Cache-Control: no-store`.

## Public

### `GET /health`

Returns a minimal status document. It does not expose key names, payload names, session IDs/counts, or secrets.

### `GET /loader/bootstrap`

Returns an obfuscated bootstrap source for the configured public URL and default payload. This is public code, not an encrypted artifact. The decoder and its data are present in the response and can be recovered. The legacy `/loader/:file` endpoint that exposed raw loader source files has been removed.

### `POST /api/init`

Accepts `text/plain` form-urlencoded fields (also JSON is accepted):

```text
key=<urlencoded-key>&hwid=<urlencoded-device-id>&file=<optional-name>
```

On success, returns a short-lived session ID and initial rolling SHA. The server stores the session in PostgreSQL so later requests may be handled by different function instances.

### `POST /api/stream`

Accepts `text/plain` fields:

```text
session=<session-id>&sha=<current-rolling-sha>
```

A successful response returns the next chunk and advances the rolling state in one database transaction. A duplicate/concurrent request cannot advance the same SHA twice. Responses use HTTPS in deployment and are not cached.

There is intentionally no client HMAC/signature field. The former HMAC verification key was embedded in the public bootstrap, making it recoverable and unsuitable as a secret. This service does not claim client-side integrity against a client owner who can patch the runtime.

## Admin

`POST /admin/api/login` body:

```json
{ "adminKey": "raw-admin-key" }
```

Success returns `{ "token": "..." }`. The key itself is SHA-256-hashed for comparison; the signed Bearer token expires according to `ADMIN_TOKEN_TTL_MIN`.

All other `/admin/api/*` endpoints require `Authorization: Bearer <token>`:

- `GET /session`, `/stats`, `/keys`, `/files`, `/audit`
- `POST /keys`, `/files`, `/files/analyze`
- `PATCH /keys/:id`
- `POST /keys/:id/reset-devices`, `/files/:name/default`
- `GET /files/:name`
- `DELETE /keys/:id`, `/files/:name`

Key hashes are not returned by the admin listing API. New raw user keys are returned only once by key creation.

## Limits

In PostgreSQL mode, the request counters are shared across Vercel function instances. Local file mode uses the default in-memory limiter and is for development only. Limits are configured in `server.js`.
