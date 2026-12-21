/**
 * capacity, embed and extract, ported from engine/src/hideinhue/core.py. Images
 * made here open in the Python engine and the other way round.
 */
import * as crypto from "./crypto";
import { DEFAULT_KDF, type KdfParams } from "./crypto";
import {
  bitsToBytes,
  bytesToBits,
  concat,
  FramingError,
  HEADER_BITS,
  HEADER_NSYM,
  headerAad,
  packHeader,
  packPayload,
  payloadOverhead,
  unpackHeader,
  unpackPayload,
  type Header,
  type Payload,
} from "./framing";
import { cloneImage, type RgbImage } from "./image";
import { isCoded, MODES, MODES_BY_NAME, type Coin, type Mode, type ModeName } from "./modes";
import { bytesToBigInt, Generator } from "./random";
import { ReedSolomonError, rsDecode, rsEncode, rsEncodedLen, rsMaxDataLen } from "./rs";

export class CapacityError extends Error {}
export class ExtractError extends Error {}
export class EmbedError extends Error {}

export type Progress = (stage: "key" | "order" | "hide" | "check" | "search") => void;

/** Plaintext bytes (text, or file data plus its name) that fit in this image. */
export function capacity(img: RgbImage, mode: ModeName, bodyNsym?: number): number {
  const m = MODES_BY_NAME[mode];
  const nsym = bodyNsym ?? m.defaultNsym;
  const n = m.nCarriers(img);
  const bodyBytes = isCoded(m)
    ? Math.floor(m.maxBodyBits(n, HEADER_BITS) / 8)
    : Math.max(0, Math.floor((Math.floor(n / m.repeat) - HEADER_BITS) / 8));
  return Math.max(0, rsMaxDataLen(bodyBytes, nsym) - crypto.TAG_LEN - 2);
}

/** The carrier permutation: identical to positions.carrier_order in Python. */
export async function carrierOrder(seed: Uint8Array, n: number, modeId: number): Promise<Uint32Array> {
  const tag = new TextEncoder().encode("hideinhue/order/v1");
  const digest = await crypto.sha256(concat(tag, new Uint8Array([modeId]), seed));
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  new Generator(bytesToBigInt(digest)).shuffle(order);
  return order;
}

function rs(data: Uint8Array, nsym: number): Uint8Array {
  try {
    return rsDecode(data, nsym);
  } catch (e) {
    if (e instanceof ReedSolomonError) throw new FramingError("Too many errors to correct.");
    throw e;
  }
}

function decode(img: RgbImage, m: Mode, order: Uint32Array): { header: Header; body: Uint8Array } {
  let rawHeader: Uint8Array;
  if (isCoded(m)) {
    if (order.length < m.headerCarriers(HEADER_BITS)) throw new FramingError("Image too small.");
    rawHeader = bitsToBytes(m.extractHeader(img, order, HEADER_BITS));
  } else {
    if (order.length < HEADER_BITS * m.repeat) throw new FramingError("Image too small.");
    rawHeader = bitsToBytes(readStream(img, m, order.subarray(0, HEADER_BITS * m.repeat)));
  }
  const header = unpackHeader(rs(rawHeader, HEADER_NSYM));
  if (header.mode !== m.id) throw new FramingError("Mode mismatch.");
  const bodyBits = rsEncodedLen(header.ctLen, header.bodyNsym) * 8;
  let rawBody: Uint8Array;
  if (isCoded(m)) {
    if (bodyBits > m.maxBodyBits(order.length, HEADER_BITS)) throw new FramingError("Declared length exceeds image.");
    rawBody = m.extractBody(img, order, HEADER_BITS, bodyBits);
  } else {
    const end = (HEADER_BITS + bodyBits) * m.repeat;
    if (end > order.length) throw new FramingError("Declared length exceeds image.");
    rawBody = readStream(img, m, order.subarray(HEADER_BITS * m.repeat, end));
  }
  return { header, body: rs(bitsToBytes(rawBody), header.bodyNsym) };
}

function readStream(img: RgbImage, m: Mode, idx: Uint32Array): Uint8Array {
  const raw = m.read(img, idx);
  if (m.repeat === 1) return raw;
  const out = new Uint8Array(raw.length / m.repeat);
  for (let i = 0; i < out.length; i++) {
    let votes = 0;
    for (let r = 0; r < m.repeat; r++) votes += raw[i * m.repeat + r];
    out[i] = votes * 2 > m.repeat ? 1 : 0;
  }
  return out;
}

/** Fair coin from the system's secure random source, 32 flips per call to it. */
function secureCoin(): Coin {
  const buf = new Uint32Array(256);
  let i = buf.length * 32;
  return () => {
    if (i >= buf.length * 32) {
      globalThis.crypto.getRandomValues(buf);
      i = 0;
    }
    const bit = (buf[i >>> 5] >>> (i & 31)) & 1;
    i++;
    return bit;
  };
}

const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

export type EmbedOptions = { bodyNsym?: number; kdf?: KdfParams; onProgress?: Progress };

/** Encrypt the payload and hide it in a copy of the cover. Save the result as PNG. */
export async function embed(
  cover: RgbImage,
  payload: Payload,
  passphrase: string,
  mode: ModeName,
  { bodyNsym, kdf = DEFAULT_KDF, onProgress }: EmbedOptions = {},
): Promise<RgbImage> {
  const img = cloneImage(cover);
  const m = MODES_BY_NAME[mode];
  const nsym = bodyNsym ?? m.defaultNsym;
  const plaintext = packPayload(payload);
  const tooBig = () =>
    new CapacityError(
      `The message needs ${plaintext.length - 2} bytes but this picture holds at most ${capacity(img, mode, nsym)} bytes in this mode.`,
    );
  const n = m.nCarriers(img);

  onProgress?.("key");
  const salt = crypto.randomBytes(crypto.SALT_LEN);
  const [key, seed] = await Promise.all([
    crypto.deriveEncryptionKey(passphrase, salt, kdf),
    crypto.derivePositionSeed(passphrase, kdf),
  ]);
  const draft: Header = { mode: m.id, bodyNsym: nsym, salt, nonce: new Uint8Array(crypto.NONCE_LEN), ctLen: 0 };
  const [nonce, ciphertext] = await crypto.encrypt(plaintext, key, headerAad(draft));
  const header: Header = { ...draft, nonce, ctLen: ciphertext.length };

  const headerStream = rsEncode(packHeader(header), HEADER_NSYM);
  const bodyStream = rsEncode(ciphertext, nsym);
  const coin = secureCoin();

  onProgress?.("order");
  let order: Uint32Array;
  if (isCoded(m)) {
    const headerBits = bytesToBits(headerStream);
    const bodyBits = bytesToBits(bodyStream);
    if (bodyBits.length > m.maxBodyBits(n, headerBits.length)) throw tooBig();
    order = await carrierOrder(seed, n, m.id);
    onProgress?.("hide");
    m.embedCoded(img, order, headerBits, bodyBits, coin);
  } else {
    const stream = bytesToBits(concat(headerStream, bodyStream));
    const bits = new Uint8Array(stream.length * m.repeat);
    for (let i = 0; i < bits.length; i++) bits[i] = stream[Math.floor(i / m.repeat)];
    if (bits.length > n) throw tooBig();
    order = await carrierOrder(seed, n, m.id);
    onProgress?.("hide");
    m.write(img, order.subarray(0, bits.length), bits, coin);
  }

  onProgress?.("check");
  let ok = false;
  try {
    const got = decode(img, m, order);
    ok = equal(got.body, ciphertext) && equal(packHeader(got.header), packHeader(header));
  } catch (e) {
    if (!(e instanceof FramingError)) throw e;
  }
  if (!ok) throw new EmbedError("Checking the picture after hiding failed. Try another picture or mode.");
  return img;
}

export const payloadBytes = (p: Payload) => (p.kind === "text" ? new TextEncoder().encode(p.text).length : p.data.length) + payloadOverhead(p) - 2;

export type ExtractOptions = { mode?: ModeName; kdf?: KdfParams; onProgress?: Progress };

/** Find and decrypt the hidden payload, trying every mode unless one is given. */
export async function extract(
  stego: RgbImage,
  passphrase: string,
  { mode, kdf = DEFAULT_KDF, onProgress }: ExtractOptions = {},
): Promise<{ payload: Payload; mode: ModeName }> {
  onProgress?.("key");
  const seed = await crypto.derivePositionSeed(passphrase, kdf);
  onProgress?.("search");
  for (const m of mode ? [MODES_BY_NAME[mode]] : MODES) {
    try {
      const { header, body } = decode(stego, m, await carrierOrder(seed, m.nCarriers(stego), m.id));
      const key = await crypto.deriveEncryptionKey(passphrase, header.salt, kdf);
      return { payload: unpackPayload(await crypto.decrypt(body, key, header.nonce, headerAad(header))), mode: m.name };
    } catch (e) {
      if (e instanceof FramingError || e instanceof crypto.DecryptionError) continue;
      throw e;
    }
  }
  throw new ExtractError("Nothing found. The passphrase is wrong or the picture holds no message.");
}
