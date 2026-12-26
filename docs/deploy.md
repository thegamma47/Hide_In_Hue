# Deploying Hide In Hue

One server with Docker runs everything: PostgreSQL, the app (API plus the built web app), and Caddy,
which gets and renews an HTTPS certificate automatically. Files are in [`deploy/`](../deploy/).

## The quick way: Render

[`render.yaml`](../render.yaml) describes the app and a PostgreSQL database on Render's free plan.
In your own Render account choose **New > Blueprint**, pick this repository, and confirm. Render
builds the Docker image, makes the database, generates `HIH_SECRET_KEY`, and serves the app over
HTTPS at `https://<name>.onrender.com`.

- Pictures are stored in the database (`HIH_STORAGE_BACKEND=database`), because a free web
  service's disk is wiped on every restart and deploy.
- A free service sleeps after a while without visitors; the first visit then takes about half a
  minute. Render's free databases also expire after a set time, so move to a paid database before
  relying on it.
- To make yourself an admin, add `HIH_ADMIN_EMAILS` (your email; several can be separated by commas) in the
  service's Environment settings, then sign up with that email.

The rest of this guide is for running everything on a server of your own.

## What you need

- A Linux server with Docker and the Compose plugin. 1 CPU and 1 GB of RAM is enough: hiding and
  opening happen in each user's browser, so the server only stores and serves pictures.
- A domain name with an A (and AAAA, if you have IPv6) record pointing at the server.
- Ports 80 and 443 open to the internet. Caddy needs port 80 for the certificate challenge and
  redirects it to HTTPS.

## First start

```bash
git clone https://github.com/thegamma47/hide_in_hue
cd hide_in_hue/deploy
cp .env.example .env
```

Fill in `deploy/.env`:

| Setting | What |
| --- | --- |
| `DOMAIN` | The domain, for example `hide.example.com` |
| `HIH_SECRET_KEY` | Signs session cookies. Generate one with `python3 -c "import secrets; print(secrets.token_hex(32))"` |
| `POSTGRES_PASSWORD` | Any long random string |
| `HIH_ADMIN_EMAILS` | Accounts with these emails become admins when they sign up, for example `["you@example.com"]` |
| `HIH_ALLOW_SIGNUP` | Set to `false` once everyone who should have an account has one |

Then:

```bash
docker compose up -d --build
docker compose ps          # db and app should say "healthy"
```

Open `https://<your domain>` and create the admin account first.

## What the production setup does

- **HTTPS only.** Caddy redirects HTTP and the app sends `Strict-Transport-Security`. Session
  cookies are `Secure`, `HttpOnly` and `SameSite=Strict`.
- **No passphrases on the server.** `HIH_SERVER_SIDE_HIDING` is `false`, so the endpoints that would
  accept a passphrase or plaintext answer 403. Browsers do the encryption and hiding.
- **Strict Content-Security-Policy.** Only the app's own scripts run; WebAssembly is allowed for
  Argon2. Pages cannot be framed.
- **Only Caddy is exposed.** The app and database publish no ports. The app trusts Caddy's
  `X-Forwarded-For`, so rate limits apply per real client.
- **Quiet logs.** Caddy logs method, path and status, without query strings or headers.

## Backups

Two things hold data: the database and the `images` volume. Back up both, together.

```bash
docker compose exec -T db pg_dump -U hideinhue hideinhue | gzip > backup-$(date +%F).sql.gz
docker run --rm -v deploy_images:/data -v "$PWD":/out alpine tar czf /out/images-$(date +%F).tgz -C /data .
```

To store pictures in S3 or another S3-compatible store instead of a volume, set
`HIH_STORAGE_BACKEND=s3`, `HIH_S3_BUCKET` and, for non-AWS stores, `HIH_S3_ENDPOINT_URL`, and pass AWS
credentials to the app container the usual way (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`).

## Updating

```bash
git pull
docker compose up -d --build
```

Tables are created on start-up and there are no schema migrations yet. Until Alembic is added, an
update that changes the database schema needs a manual migration; none so far has.

## Checking a deployment

```bash
curl -sI https://<your domain>/api/health    # 200, with content-security-policy and strict-transport-security
curl -sI http://<your domain>/               # 308 redirect to https
```

This setup was tested end to end on a local machine with `DOMAIN=localhost` (Caddy then uses its own
local certificate authority). Health checks passed; HTTP redirected to HTTPS; the security headers were
present. The browser test suite also passed against it: hiding and opening in all four modes, pictures
made by the Python engine, accounts, sending and opening. Every request was recorded, and none
carried a passphrase or message text.

## What the server can still see

The server never sees messages or passphrases. It does see who sent a picture to whom and when,
the picture itself (which looks like an ordinary photo), its size, the mode, and the quality figures
the sender's browser reports. A malicious or compromised server could also send altered JavaScript
to users; that risk applies to every web app that encrypts in the browser. Anyone who needs to
rule it out can use the Python engine or CLI, which read and write the same pictures.
