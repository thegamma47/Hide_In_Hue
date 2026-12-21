# Hide In Hue

Encrypted image steganography: hide a message or file inside a picture so that only someone with the
passphrase can find it, and nobody else can tell it is there.

This is the second version of HideInHue, an image steganography project that began as a
DRDO internship prototype. It adds real encryption, key-driven pixel selection, error correction and
measurement, and grows into a research project and a web app.

## Repository layout

| Folder | What | Status |
| --- | --- | --- |
| [`engine/`](engine/) | Python library and CLI: encryption, framing, embedding modes, metrics | `lsbm`, `stealth`, `qim`, `robust` modes |
| [`api/`](api/) | FastAPI backend: accounts, inbox, delivering pictures | v2: never receives passphrases |
| [`web/`](web/) | React frontend with a TypeScript port of the engine that runs in the browser | v2 |
| [`research/`](research/) | Robustness bench and steganalysis (RS, chi-square, SPAM classifier) | Results for every mode |
| [`deploy/`](deploy/) | Production setup: PostgreSQL, the app, Caddy for HTTPS | Tested locally end to end |
| [`docs/`](docs/) | [Project report](docs/report.md) and [deployment guide](docs/deploy.md) | |

## Quick start

Run the whole app with Docker:

```bash
cp .env.example .env     # set HIH_SECRET_KEY and POSTGRES_PASSWORD
docker compose up --build
```

Then open http://localhost:8000. To put it on a server with HTTPS, follow
[docs/deploy.md](docs/deploy.md).

Or develop each part on its own:

```bash
pip install -e "engine[dev]" -e "api[dev]"
uvicorn hideinhue_api.main:app --reload --port 8000     # API
cd web && npm install && npm run dev                    # web app on :5173
```

The engine also works on its own from the command line:

```bash
hideinhue embed photo.jpg stego.png -m "hello"
hideinhue extract stego.png
```

## Roadmap

1. Scope and setup
2. ~~Engine core: encryption, error correction, keyed shuffle, `lsbm` and `qim` modes~~ done
3. ~~Robust mode (JPEG DCT domain) and the test bench~~ done
4. ~~Web app v1~~ done
5. ~~Research experiments: adaptive embedding (stealth mode), steganalysis~~ done
6. ~~End-to-end browser mode, deployment, write-up~~ done

Next ideas are in the report's [limitations and future work](docs/report.md#8-limitations-and-future-work):
surviving crops and resizing, stronger detectors (SRM, SRNet) on standard datasets, and a JPEG-domain
adaptive mode.

## Security notes

- Never commit secrets: use a `.env` file (ignored by git).
- Messages are encrypted and hidden in the browser. The server stores finished pictures and metadata
  (who sent what to whom, and when) and never receives a message or passphrase.
- `/local` hides and opens pictures without an account, with nothing uploaded.
- The message is protected by AES-256-GCM, not by hiding alone; choose a long passphrase.
