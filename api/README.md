# HideInHue API

FastAPI backend. Users send each other stego images; the server stores only the images and metadata,
never the message, the passphrase or a key.

Since v0.2 the web app encrypts and hides messages **in the browser** (see `web/src/engine`) and uploads
only the finished picture, so by default this server never receives a passphrase or plaintext at all.
The older endpoints that do the work here are switched off unless `HIH_SERVER_SIDE_HIDING=true`.

## Run it

```bash
pip install -e ../engine[metrics] -e ".[dev]"
cp .env.example .env            # set HIH_SECRET_KEY
uvicorn hideinhue_api.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs. Tests: `pytest -q`.

## Endpoints

| Method | Path | What |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Account and session cookie |
| GET | `/api/auth/me` | Current user |
| POST | `/api/messages/upload` | Deliver a PNG the browser already hid a message in (multipart: `image`, `recipient_email`, `mode`, `psnr_db`, `ssim`) |
| GET | `/api/messages/inbox`, `/api/messages/sent` | Lists |
| GET | `/api/messages/{id}`, `/api/messages/{id}/image` | Details, the stego PNG |
| POST | `/api/messages/{id}/opened` | The recipient opened it (in their browser) |
| DELETE | `/api/messages/{id}` | Delete for both people |
| POST | `/api/tools/capacity` | How much each mode can hide in a picture |
| POST | `/api/messages` | *Server-side hiding only:* hide text or a file in an uploaded picture and send it |
| POST | `/api/messages/{id}/extract` | *Server-side hiding only:* open with the passphrase |
| POST | `/api/tools/extract` | *Server-side hiding only:* open any uploaded picture |
| GET, PATCH | `/api/admin/users`, `/api/admin/users/{id}` | Admins: list, turn off, change role |

## Security

- Session: signed JWT in an `httpOnly`, `SameSite=Strict` cookie (`secure` with `HIH_COOKIE_SECURE=true`).
- Passwords hashed with Argon2id. Login answers the same way for unknown emails and wrong passwords.
- Rate limits on login, sign-up and extraction (in memory, per process).
- Only the sender and recipient can see, open or delete a message; anyone else gets 404.
- Uploads are checked by content, limited to 20 MB and 40 megapixels. Uploaded stego pictures must be
  PNG and are re-encoded before storage, which drops metadata chunks.
- With the default `HIH_SERVER_SIDE_HIDING=false` no endpoint accepts a passphrase or plaintext.
  When it is turned on, they are used in memory during the request and never stored or logged.
- Responses carry a strict Content-Security-Policy (the app's own scripts only, plus
  `'wasm-unsafe-eval'` for the Argon2 WebAssembly), `frame-ancestors 'none'`, and HSTS when
  `HIH_COOKIE_SECURE=true`.

## Configuration

Environment variables, prefixed `HIH_` (see `.env.example`): `SECRET_KEY`, `DATABASE_URL` (SQLite or
`postgresql+psycopg://…`), `STORAGE_BACKEND` (`local` or `s3`), `STORAGE_DIR`, `S3_BUCKET`,
`S3_ENDPOINT_URL`, `CORS_ORIGINS`, `ADMIN_EMAILS`, `ALLOW_SIGNUP`, `COOKIE_SECURE`, `MAX_UPLOAD_MB`,
`SERVER_SIDE_HIDING`.

Tables are created on start-up. There are no migrations yet: add Alembic before the first change to the
database schema, or existing deployments will not pick it up.
