# HideInHue web app

React + TypeScript + Vite. Messages are encrypted and hidden **in the browser**: keys, passphrases and
the message never leave the device. The server only stores and delivers finished pictures.

Between accounts, messages are locked with end-to-end keys (`src/keys.ts`, `src/account.ts`): there
is nothing to share, and an extra passphrase is optional. The unlocked private key is kept on the
device as a non-extractable `CryptoKey` in IndexedDB (`src/keystore.ts`) and removed on logout.

```bash
npm install
npm run dev      # http://localhost:5173, proxies /api to the API on port 8000
npm run build    # type-checks and builds to dist/
npm test         # browser engine tests (Node)
```

Hiding offers two everyday choices: *Hard to detect* (the `stealth` mode, falling back to `lsbm`
when a message doesn't fit) and *Survives sharing* (`robust`). *More options* lists all four modes.

New messages show as a count on Inbox and in the tab title, with a pop-up when one arrives and
optional desktop notifications (`src/notify.tsx`). The app checks every 8 seconds, and right away
when the tab comes back into view.

Design: warm paper, Newsreader for headlines and Schibsted Grotesk for the interface; light by
default with a dark mode (`src/theme.ts`). Signed-out visitors land on `/`, a landing page whose
drag-to-reveal demo (`src/components/Reveal.tsx`) uncovers the real map of pixels that changed when a
message was hidden in the photo. Its pictures are made by `scripts/make_landing_assets.py` from CC0
and public-domain photos.

Screens: landing page, log in (`/login`) or create an account (`/signup`), unlock on a new device, inbox, sent, new message (picture,
mode, text or file, optional passphrase), message (open, download picture, delete), open an image received
elsewhere, people (admins only), and `/local`: hide or open a picture without an account, with
nothing uploaded.

## The browser engine (`src/engine/`)

A TypeScript port of the Python engine that reads and writes exactly the same format, so a picture
made on either side opens on the other.

| File | What |
| --- | --- |
| `crypto.ts` | Argon2id ([hash-wasm](https://github.com/Daninet/hash-wasm), WebAssembly) and AES-256-GCM (WebCrypto) |
| `random.ts` | NumPy's SeedSequence, PCG64, `shuffle` and `integers`, reproduced bit for bit |
| `rs.ts` | Reed-Solomon compatible with Python's `reedsolo` |
| `framing.ts` | Header, envelope, bits |
| `modes.ts`, `hill.ts`, `stc.ts` | The four modes, HILL costs, syndrome-trellis codes |
| `core.ts` | `capacity`, `embed`, `extract` |
| `metrics.ts` | PSNR and SSIM (as scikit-image computes them) |
| `browser.ts` | Lossless decode/encode: colour management and alpha premultiplication off |
| `worker.ts`, `client.ts` | Runs it all in a Web Worker so the page stays responsive |

Covers over 3 megapixels are scaled down before hiding, which keeps time, memory and the PNG size
reasonable on phones.

Timings for a 2000 × 1500 cover, measured in Node on the build container (two runs; they varied by
up to 40%):

| Mode | Hide | Open, mode known | Open, mode unknown |
| --- | --- | --- | --- |
| lsbm | 1.3–2.3 s | 1.8 s | 1.6 s |
| stealth | 8–11 s | 2.4 s | 2.5–3.0 s |
| qim | 0.9–1.3 s | 0.9 s | 2.6–3.6 s |
| robust | 1.4 s | 0.9 s | 3.5 s |

The inbox knows each message's mode; "Open a picture" tries the modes in turn.
Most of the time goes to Argon2id (64 MiB, deliberately slow) and to shuffling up to 9 million carrier
positions; stealth's trellis search takes 1.15 billion steps at this size.

### Tests

`tests/fixtures.json` holds reference values from the Python engine (NumPy's generator, Reed-Solomon
output, Argon2id, DCT and HILL values, and stego pictures in every mode). `npm test` checks the port
against them; `tests/interop.test.ts` also hides pictures here and opens them with Python (set
`HIH_INTEROP=1` to require Python rather than skip). Regenerate fixtures with
`python tests/make_fixtures.py` after changing the format.
