# Hide In Hue

Encrypted image steganography: hide a message or file inside a picture so that only someone with the
passphrase can find it, and nobody else can tell it is there.

This is the second version of HideInHue, an image steganography project that began as a
DRDO internship prototype. It adds real encryption, key-driven pixel selection, error correction and
measurement, and grows into a research project and a web app.

## Repository layout

| Folder | What | Status |
| --- | --- | --- |
| [`engine/`](engine/) | Python library and CLI: encryption, framing, embedding modes, metrics | `lsbm`, `qim`, `robust` modes |
| `api/` | FastAPI backend: users, inbox, background jobs | Planned (phase 4) |
| `web/` | React frontend | Planned (phase 4) |
| [`research/`](research/) | Test bench: quality, capacity and robustness of every mode | Bench done; steganalysis in phase 5 |

## Quick start

```bash
cd engine
pip install -e ".[dev]"
pytest -q
hideinhue embed photo.jpg stego.png -m "hello"
hideinhue extract stego.png
```

## Roadmap

1. Scope and setup
2. ~~Engine core: encryption, error correction, keyed shuffle, `lsbm` and `qim` modes~~ done
3. ~~Robust mode (JPEG DCT domain) and the test bench~~ done
4. **Web app v1** ← next
5. Research experiments: adaptive embedding, steganalysis
6. End-to-end browser mode, deployment, write-up

## Security notes

- Never commit secrets: use a `.env` file (ignored by git).
- The message is protected by AES-256-GCM, not by hiding alone; choose a long passphrase.
