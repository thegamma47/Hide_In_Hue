# HideInHue API

FastAPI backend. Users send each other stego images; the server stores only the images and metadata,
never the message, the passphrase or a key.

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
| POST | `/api/messages` | Hide text or a file in an uploaded picture and send it (multipart) |
| GET | `/api/messages/inbox`, `/api/messages/sent` | Lists |
| GET | `/api/messages/{id}`, `/api/messages/{id}/image` | Details, the stego PNG |
| POST | `/api/messages/{id}/extract` | Open with the passphrase |
| DELETE | `/api/messages/{id}` | Delete for both people |
| POST | `/api/tools/capacity` | How much each mode can hide in a picture |
| POST | `/api/tools/extract` | Open any uploaded picture |
| GET, PATCH | `/api/admin/users`, `/api/admin/users/{id}` | Admins: list, turn off, change role |

## Security

- Session: signed JWT in an `httpOnly`, `SameSite=Strict` cookie (`secure` with `HIH_COOKIE_SECURE=true`).
- Passwords hashed with Argon2id. Login answers the same way for unknown emails and wrong passwords.
- Rate limits on login, sign-up and extraction (in memory, per process).
- Only the sender and recipient can see, open or delete a message; anyone else gets 404.
- Uploads are checked by content, limited to 20 MB and 40 megapixels.
- The passphrase and plaintext are used in memory during a request and never stored or logged.
  In v1 the server does see them during that request; v2 moves encryption and embedding into the browser.

## Configuration

Environment variables, prefixed `HIH_` (see `.env.example`): `SECRET_KEY`, `DATABASE_URL` (SQLite or
`postgresql+psycopg://…`), `STORAGE_BACKEND` (`local` or `s3`), `STORAGE_DIR`, `S3_BUCKET`,
`S3_ENDPOINT_URL`, `CORS_ORIGINS`, `ADMIN_EMAILS`, `ALLOW_SIGNUP`, `COOKIE_SECURE`, `MAX_UPLOAD_MB`.

Tables are created on start-up; database migrations (Alembic) come before the first production deploy.
