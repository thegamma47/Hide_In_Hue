<div align="center">

<img src="web/public/favicon.svg" width="72" alt="Hide In Hue logo: a serif H whose crossbar is four colours">

# Hide In Hue

**Your image. Another story.**

Hide a private message inside an ordinary photo. It looks exactly the same,
and only the person you send it to can read what it carries.

[**Try it live →**](https://hideinhue.onrender.com) &nbsp;·&nbsp; [Project report](docs/report.md) &nbsp;·&nbsp; [Deployment guide](docs/deploy.md)

[![app](https://github.com/thegamma47/Hide_In_Hue/actions/workflows/app.yml/badge.svg)](https://github.com/thegamma47/Hide_In_Hue/actions/workflows/app.yml)
![Python 3.10+](https://img.shields.io/badge/python-3.10%2B-3776ab)
![TypeScript](https://img.shields.io/badge/TypeScript-React%2019-3178c6)
![AES-256-GCM](https://img.shields.io/badge/encryption-AES--256--GCM-1f7a4d)

<img src="docs/screenshots/landing.webp" alt="The Hide In Hue landing page: the headline 'Your image. Another story.' beside floating photo cards" width="100%">

</div>

> The live demo runs on Render's free plan. If nobody has visited for a while, the first page takes
> about 30 seconds to wake up.

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [The four ways to hide](#the-four-ways-to-hide)
- [Run it on your computer](#run-it-on-your-computer)
- [Command line](#command-line)
- [Tests](#tests)
- [Put it online](#put-it-online)
- [Settings](#settings)
- [Project structure](#project-structure)
- [Security and limits](#security-and-limits)
- [Roadmap](#roadmap)
- [Author](#author)

## What it does

Hide In Hue is image steganography that you can actually use: an app for sending secret messages
inside photos, and a research project that measures how well each hiding method works.

- **Nothing to share.** Every account has its own key pair, made in the browser. A message is locked
  to the recipient's key, so there is no passphrase to pass on in person.
- **The server never sees your message.** Encryption and hiding both happen in your browser. The
  server only stores the finished picture.
- **Real encryption, not just hiding.** Messages are encrypted with AES-256-GCM before they go into the
  picture, with Reed-Solomon error correction and a key-driven choice of pixels.
- **Four ways to hide**, from "fits the most" to "hard to detect" to "survives WhatsApp-style
  compression", each measured in the [research bench](research/).
- **Text or files.** Hide a message, or attach a small file instead.
- **New-message pop-ups**, an unread badge, and the count in the browser tab.
- **No-account mode.** `/local` hides and opens pictures with a passphrase, entirely on your device.
- **Light and dark themes**, and it works on phones.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/reveal.webp" alt="The reveal demo: a note made of the changed pixels themselves"><br><sub><b>Drag-to-reveal.</b> Wipe away the photo to see every pixel that changed, and the note appears, made of those pixels.</sub></td>
    <td width="50%"><img src="docs/screenshots/landing-dark.webp" alt="The landing page in dark mode"><br><sub><b>Dark mode.</b> Light by default; the choice is remembered on the device.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/signup.webp" alt="The sign-up page"><br><sub><b>Sign up.</b> Your keys are made on your device when you create an account.</sub></td>
    <td><img src="docs/screenshots/compose.webp" alt="Writing a new message with a photo of a cat"><br><sub><b>New message.</b> Pick a photo, write to someone, choose how to hide it.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/inbox-notification.webp" alt="The inbox with an unread badge and a new-message pop-up"><br><sub><b>Inbox.</b> New messages pop up, with an unread badge.</sub></td>
    <td><img src="docs/screenshots/message-open.webp" alt="An opened message beside its photo"><br><sub><b>Open a message.</b> One click; it opens with your key.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/no-account.webp" alt="Hiding a message without an account"><br><sub><b>No account needed.</b> Hide and open with a passphrase; nothing is uploaded.</sub></td>
    <td><img src="docs/screenshots/phone.webp" alt="The landing page and the inbox on a phone"><br><sub><b>On a phone.</b> The landing page and the inbox.</sub></td>
  </tr>
</table>

## How it works

```mermaid
sequenceDiagram
    autonumber
    participant A as Alice's browser
    participant S as Server
    participant B as Bob's browser
    A->>S: Ask for Bob's public key
    S-->>A: Bob's public key
    Note over A: Make a random one-time secret.<br/>Lock it to Bob's key and to Alice's own (ECDH P-256).
    Note over A: Encrypt the message with the secret (AES-256-GCM),<br/>add error correction, hide it in the photo's pixels.
    A->>S: Finished picture + the two locked secrets
    S-->>B: "New message from Alice"
    B->>S: Fetch the picture and Bob's locked secret
    Note over B: Unlock the secret with Bob's private key,<br/>find the pixels, decrypt the message.
```

- **Your password is never sent.** The browser turns it into two keys with Argon2id: one proves who
  you are to the server, the other locks your private key. The server stores only the locked private
  key, which it cannot open.
- **The picture looks the same.** The default methods change each chosen pixel by at most one shade in 256.
  On the landing page's espresso, a 66,000-character note changed 42% of the pixels and the picture
  still measures 55.9 dB, which looks identical.
- **Only the key finds it.** The key decides which pixels carry the message and in what order, so
  without it the changes look like random noise.

The full design, with the maths and the measurements, is in the [project report](docs/report.md).

## The four ways to hide

In the app you choose between **Hard to detect** (the default) and **Survives sharing**. **More
options** shows all four.

| In the app | Method | Picture quality* | Survives JPEG? | Detection score** |
| --- | --- | --- | --- | --- |
| **Hard to detect** | `stealth`: adaptive, hides in busy textures (HILL costs + syndrome-trellis codes) | 63.3 dB | No | 0.490 |
| **Standard** | `lsbm`: ±1 changes, the most room | 54.1 dB | No | 0.398 |
| **Brightness only** | `qim`: quantisation in the brightness channel | 43.7 dB | No | 0.270 |
| **Survives sharing** | `robust`: quantisation in JPEG's frequency domain | 41.9 dB | Yes, down to quality 60 | n/a*** |

<sub>\* Mean PSNR with the picture half full; above about 40 dB looks the same to the eye.
\*\* Error rate of a SPAM steganalysis detector at 0.1 bits per pixel: 0.5 means it is only
guessing. \*\*\* Not comparable: built to survive recompression, not to stay unseen. All figures are from
[`research/results`](research/results/).</sub>

## Run it on your computer

You need **Git**, **Python 3.10 or newer** (3.12 is what CI uses) and **Node.js 22**.

**1. Get the code**

```bash
git clone https://github.com/thegamma47/Hide_In_Hue.git
cd Hide_In_Hue
```

**2. Start the backend** (first terminal)

```bash
python3 -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -e engine -e api
uvicorn hideinhue_api.main:app --reload --port 8000
```

Wait for `Application startup complete`. The backend makes a local SQLite database by itself; nothing
else to set up.

**3. Start the website** (second terminal)

```bash
cd Hide_In_Hue/web
npm install
npm run dev
```

**4. Open http://localhost:5173**, create an account, and send a message to a second account (use a
private window for the second person).

<details>
<summary><b>Or run everything with Docker</b></summary>

```bash
cp .env.example .env     # set HIH_SECRET_KEY and POSTGRES_PASSWORD
docker compose up --build
```

Then open http://localhost:8000. This runs the built website, the API and PostgreSQL together.

</details>

<details>
<summary><b>Common problems</b></summary>

- **`http proxy error … ECONNREFUSED` in the website terminal:** the backend isn't running. Start it
  (step 2) and the errors stop.
- **`Found another Vite dev process`:** an old copy of the website is still running. Close it, or stop
  it with `kill <PID>` using the number in the message.
- **The page looks old after an update:** press Cmd+Shift+R (Ctrl+Shift+R on Windows) to reload
  without the cache.
- **`git checkout` refuses because of `package-lock.json`:** run
  `git checkout -- web/package-lock.json`, then try again.

</details>

## Command line

The engine also works on its own, without the app:

```bash
hideinhue capacity photo.jpg                                   # how much each mode can hold
hideinhue embed photo.jpg secret.png -m "meet at six"          # asks for a passphrase
hideinhue embed photo.jpg secret.png -f notes.pdf --mode stealth
hideinhue extract secret.png                                   # prints the message
hideinhue extract secret.png -o recovered.pdf                  # or saves the file
```

For scripts, set the passphrase in `HIDEINHUE_PASSPHRASE` instead of typing it.

## Tests

```bash
pip install -e "engine[dev]" -e "api[dev]"
pytest engine/tests                # engine: every mode hides and recovers, the CLI
pytest api/tests                   # API: accounts, keys, messages, storage
cd web && npm test                 # browser engine, bit-exact with Python
```

Every push runs these on GitHub Actions, along with a production build of the website and the Docker
image.

The research bench and the steganalysis experiments have their own instructions in
[`research/README.md`](research/README.md):

```bash
pip install -r research/requirements.txt
python research/bench/run_bench.py                    # robustness: JPEG, noise, resizing, cropping
python research/steganalysis/run_steganalysis.py      # detectability: RS, chi-square, SPAM
```

## Put it online

**On Render (free):** in your Render dashboard choose **New → Blueprint**, pick this repository, and
confirm. [`render.yaml`](render.yaml) creates the app and a PostgreSQL database, generates the secret
key, and keeps pictures in the database (a free service's disk is wiped on every restart). Every push
to `main` then deploys by itself.

**On your own server:** Docker Compose with PostgreSQL and Caddy for automatic HTTPS. See the
[deployment guide](docs/deploy.md).

## Settings

All settings are environment variables starting with `HIH_`. The ones you are most likely to change:

| Variable | What it does | Default |
| --- | --- | --- |
| `HIH_SECRET_KEY` | Signs login sessions. Set a long random value in production. | random at each start |
| `HIH_DATABASE_URL` | Where accounts and messages live; `postgres://` addresses work as given. | `sqlite:///./hideinhue.db` |
| `HIH_STORAGE_BACKEND` | Where pictures are kept: `local`, `s3` or `database`. | `local` |
| `HIH_ADMIN_EMAILS` | Accounts with these emails become admins: one email, or several separated by commas. | none |
| `HIH_ALLOW_SIGNUP` | Set to `false` to stop new sign-ups. | `true` |
| `HIH_COOKIE_SECURE` | Send the session cookie over HTTPS only. Turn on in production. | `false` |

The full list is in [`api/src/hideinhue_api/config.py`](api/src/hideinhue_api/config.py).

## Project structure

```
Hide_In_Hue/
├── engine/      Python library and CLI: encryption, framing, the four hiding methods, quality metrics
├── api/         FastAPI backend: accounts, keys, inbox, storing and serving pictures
├── web/         React + TypeScript app, with a bit-exact port of the engine that runs in the browser
├── research/    Robustness bench and steganalysis experiments, with results
├── deploy/      Production setup on your own server: PostgreSQL, the app, Caddy for HTTPS
├── docs/        Project report, deployment guide, screenshots
├── render.yaml  One-click setup for Render
└── Dockerfile   One image: the built website served by the backend
```

| Part | Built with |
| --- | --- |
| Engine | Python, NumPy, `cryptography` (AES-256-GCM), Argon2id, Reed-Solomon |
| Backend | FastAPI, SQLAlchemy, SQLite or PostgreSQL, Argon2 password hashing |
| Website | React 19, TypeScript, Vite, WebCrypto, hash-wasm, a Web Worker for the heavy work |
| Hosting | Docker, Render, or Docker Compose with Caddy |

## Security and limits

- **What the server can see:** the finished pictures and who sent one to whom, and when. Never the
  message, a passphrase, your password or a usable key.
- **Your password can't be reset.** It protects your private key. Forget it, and old messages can't be
  opened; that is the price of the server not holding your key.
- **Hiding is not the protection; encryption is.** Even if someone suspects a picture, the message is
  locked with AES-256-GCM.
- **Keep the original file.** Only *Survives sharing* gets through recompression, and nothing survives
  cropping or resizing yet.
- **No key verification yet.** You trust the server to hand out the right public key; comparing keys
  in person is on the roadmap.
- **Never commit secrets.** Use a `.env` file, which git ignores.

## Roadmap

- [x] Encryption, error correction, key-driven pixel choice, `lsbm` and `qim`
- [x] `robust` mode for JPEG, and the robustness bench
- [x] Web app, accounts and inbox
- [x] `stealth` mode and steganalysis experiments
- [x] Everything happens in the browser; deployment; [project report](docs/report.md)
- [x] End-to-end keys, notifications, simpler choices, new design and dark mode
- [x] Live on Render
- [ ] Password recovery with a one-time recovery code
- [ ] Replies, and sending to several people
- [ ] Surviving crops and resizing
- [ ] Stronger detectors (SRM, SRNet) on standard datasets

## Author

Designed and built by **Abhay Rajpoot** ([@thegamma47](https://github.com/thegamma47)).

Hide In Hue v2 grows out of HideInHue, an image steganography prototype begun during a DRDO
internship. Landing page photos are CC0 and public domain, from scikit-image's sample data.
