# Hide In Hue

*Your image. Another story.*

Encrypted image steganography: hide a message or file inside a picture so that only the person you
send it to can find it, and nobody else can tell it is there.

This is the second version of HideInHue, an image steganography project that began as a
DRDO internship prototype. It adds real encryption, key-driven pixel selection, error correction and
measurement, and grows into a research project and a web app.

## Repository layout

| Folder | What | Status |
| --- | --- | --- |
| [`engine/`](engine/) | Python library and CLI: encryption, framing, embedding modes, metrics | `lsbm`, `stealth`, `qim`, `robust` modes |
| [`api/`](api/) | FastAPI backend: accounts, inbox, delivering pictures | v3: end-to-end keys; never receives a key, passphrase or message |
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

Then open http://localhost:8000. To put it online, use the Render Blueprint
([`render.yaml`](render.yaml): New > Blueprint in your Render account) or, on a server of your own
with HTTPS, follow [docs/deploy.md](docs/deploy.md).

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
7. Product polish
   - ~~End-to-end keys: no passphrase to share~~ done
   - ~~Simpler hiding choices~~ done
   - ~~New-message notifications~~ done
   - ~~New design: landing page with a drag-to-reveal demo, sign-up, app screens, dark mode~~ done

Next ideas are in the report's [limitations and future work](docs/report.md#8-limitations-and-future-work):
surviving crops and resizing, stronger detectors (SRM, SRNet) on standard datasets, and a JPEG-domain
adaptive mode.

## Security notes

- Never commit secrets: use a `.env` file (ignored by git).
- Messages are encrypted and hidden in the browser. The server stores finished pictures and metadata
  (who sent what to whom, and when) and never receives a message, passphrase or usable key.
- Messages between accounts are locked with end-to-end keys (ECDH P-256), so there is no passphrase
  to share. Your password protects your private key and can't be reset: forget it and old messages
  can't be opened. See the report's [end-to-end keys](docs/report.md#71-end-to-end-keys) section.
- `/local` hides and opens pictures without an account, with nothing uploaded, using a passphrase.
- The message is protected by AES-256-GCM, not by hiding alone; choose a long password.

## Author

Designed and built by **Abhay Rajpoot** ([@thegamma47](https://github.com/thegamma47)).
Live at [hideinhue.onrender.com](https://hideinhue.onrender.com).
