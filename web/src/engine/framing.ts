/**
 * Byte layouts shared with the Python engine (framing.py): the 37-byte hidden
 * header, the plaintext envelope, and bit packing.
 */
import { NONCE_LEN, SALT_LEN } from "./crypto";

export const MAGIC = [0x48, 0x48]; // "HH"
export const VERSION = 1;
export const HEADER_LEN = 2 + 1 + 1 + 1 + SALT_LEN + NONCE_LEN + 4; // 37
export const HEADER_NSYM = 16;
export const HEADER_BITS = (HEADER_LEN + HEADER_NSYM) * 8; // 424
const RS_BLOCK = 255;

export const KIND_TEXT = 0;
export const KIND_FILE = 1;

export class FramingError extends Error {}

export type Header = { mode: number; bodyNsym: number; salt: Uint8Array; nonce: Uint8Array; ctLen: number };

export function packHeader(h: Header): Uint8Array {
  const out = new Uint8Array(HEADER_LEN);
  out.set(MAGIC, 0);
  out[2] = VERSION;
  out[3] = h.mode;
  out[4] = h.bodyNsym;
  out.set(h.salt, 5);
  out.set(h.nonce, 5 + SALT_LEN);
  new DataView(out.buffer).setUint32(5 + SALT_LEN + NONCE_LEN, h.ctLen, false);
  return out;
}

export function unpackHeader(raw: Uint8Array): Header {
  if (raw.length !== HEADER_LEN) throw new FramingError("Bad header length.");
  if (raw[0] !== MAGIC[0] || raw[1] !== MAGIC[1]) throw new FramingError("Bad magic.");
  if (raw[2] !== VERSION) throw new FramingError(`Unsupported format version ${raw[2]}.`);
  const bodyNsym = raw[4];
  if (bodyNsym >= RS_BLOCK - 1) throw new FramingError("Bad error-correction setting.");
  return {
    mode: raw[3],
    bodyNsym,
    salt: raw.slice(5, 5 + SALT_LEN),
    nonce: raw.slice(5 + SALT_LEN, 5 + SALT_LEN + NONCE_LEN),
    ctLen: new DataView(raw.buffer, raw.byteOffset).getUint32(5 + SALT_LEN + NONCE_LEN, false),
  };
}

/** Associated data bound into the GCM tag, so header fields cannot be swapped. */
export function headerAad(h: Header): Uint8Array {
  return new Uint8Array([...MAGIC, VERSION, h.mode, h.bodyNsym]);
}

// ------------------------------------------------------------------ envelope

export type Payload = { kind: "text"; text: string } | { kind: "file"; name: string; data: Uint8Array };

const enc = new TextEncoder();

export function packPayload(p: Payload): Uint8Array {
  if (p.kind === "text") {
    const data = enc.encode(p.text);
    const out = new Uint8Array(2 + data.length);
    out[0] = KIND_TEXT;
    out.set(data, 2);
    return out;
  }
  const name = enc.encode(p.name);
  if (name.length > 255) throw new Error("File name is longer than 255 bytes.");
  const out = new Uint8Array(2 + name.length + p.data.length);
  out[0] = KIND_FILE;
  out[1] = name.length;
  out.set(name, 2);
  out.set(p.data, 2 + name.length);
  return out;
}

export function unpackPayload(raw: Uint8Array): Payload {
  if (raw.length < 2) throw new FramingError("Envelope too short.");
  const [kind, nameLen] = raw;
  if ((kind !== KIND_TEXT && kind !== KIND_FILE) || raw.length < 2 + nameLen) throw new FramingError("Malformed envelope.");
  const dec = new TextDecoder("utf-8", { fatal: true });
  if (kind === KIND_TEXT) return { kind: "text", text: dec.decode(raw.subarray(2 + nameLen)) };
  return { kind: "file", name: dec.decode(raw.subarray(2, 2 + nameLen)), data: raw.slice(2 + nameLen) };
}

/** Bytes the envelope adds to the user's data (kind, name length, name). */
export function payloadOverhead(p: Payload): number {
  return p.kind === "text" ? 2 : 2 + enc.encode(p.name).length;
}

// ---------------------------------------------------------------------- bits

export function bytesToBits(data: Uint8Array): Uint8Array {
  const bits = new Uint8Array(data.length * 8);
  for (let i = 0; i < data.length; i++) for (let b = 0; b < 8; b++) bits[i * 8 + b] = (data[i] >> (7 - b)) & 1;
  return bits;
}

export function bitsToBytes(bits: Uint8Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) out[i >> 3] |= 0x80 >> (i & 7);
  return out;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
