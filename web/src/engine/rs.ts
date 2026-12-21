/**
 * Reed-Solomon over GF(2^8), compatible with Python's `reedsolo.RSCodec(nsym, nsize=255)`
 * (primitive polynomial 0x11d, generator 2, first consecutive root 0).
 *
 * Data is cut into blocks of 255 - nsym bytes; each block gets nsym parity
 * bytes appended. Decoding corrects up to nsym / 2 wrong bytes per block.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}

export class ReedSolomonError extends Error {}

const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);
const div = (a: number, b: number) => {
  if (b === 0) throw new ReedSolomonError("Division by zero.");
  return a === 0 ? 0 : EXP[(LOG[a] + 255 - LOG[b]) % 255];
};
const pow = (a: number, n: number) => EXP[(((LOG[a] * n) % 255) + 255) % 255];
const inverse = (a: number) => EXP[255 - LOG[a]];

// Polynomials are arrays of coefficients, highest degree first (as in reedsolo).
function polyMul(p: number[], q: number[]): number[] {
  const r = new Array<number>(p.length + q.length - 1).fill(0);
  for (let j = 0; j < q.length; j++) for (let i = 0; i < p.length; i++) r[i + j] ^= mul(p[i], q[j]);
  return r;
}
function polyScale(p: number[], x: number): number[] {
  return p.map((c) => mul(c, x));
}
function polyAdd(p: number[], q: number[]): number[] {
  const r = new Array<number>(Math.max(p.length, q.length)).fill(0);
  for (let i = 0; i < p.length; i++) r[i + r.length - p.length] = p[i];
  for (let i = 0; i < q.length; i++) r[i + r.length - q.length] ^= q[i];
  return r;
}
function polyEval(p: ArrayLike<number>, x: number): number {
  let y = p[0];
  for (let i = 1; i < p.length; i++) y = mul(y, x) ^ p[i];
  return y;
}

const generators = new Map<number, number[]>();
function generator(nsym: number): number[] {
  let g = generators.get(nsym);
  if (!g) {
    g = [1];
    for (let i = 0; i < nsym; i++) g = polyMul(g, [1, pow(2, i)]);
    generators.set(nsym, g);
  }
  return g;
}

function encodeBlock(msg: Uint8Array, nsym: number): Uint8Array {
  const gen = generator(nsym);
  const out = new Uint8Array(msg.length + nsym);
  out.set(msg);
  for (let i = 0; i < msg.length; i++) {
    const coef = out[i];
    if (coef === 0) continue;
    const lc = LOG[coef];
    for (let j = 1; j < gen.length; j++) if (gen[j]) out[i + j] ^= EXP[lc + LOG[gen[j]]];
  }
  out.set(msg); // the division overwrote the message part; restore it (systematic code)
  return out;
}

function syndromes(block: Uint8Array, nsym: number): number[] {
  const s = new Array<number>(nsym);
  for (let i = 0; i < nsym; i++) s[i] = polyEval(block, pow(2, i));
  return s;
}

/** Berlekamp-Massey: the error locator polynomial (highest degree first). */
function errorLocator(synd: number[], nsym: number): number[] {
  let errLoc = [1];
  let oldLoc = [1];
  for (let i = 0; i < nsym; i++) {
    let delta = synd[i];
    for (let j = 1; j < errLoc.length; j++) delta ^= mul(errLoc[errLoc.length - 1 - j], synd[i - j]);
    oldLoc = [...oldLoc, 0];
    if (delta !== 0) {
      if (oldLoc.length > errLoc.length) {
        const newLoc = polyScale(oldLoc, delta);
        oldLoc = polyScale(errLoc, inverse(delta));
        errLoc = newLoc;
      }
      errLoc = polyAdd(errLoc, polyScale(oldLoc, delta));
    }
  }
  while (errLoc.length && errLoc[0] === 0) errLoc.shift();
  const errs = errLoc.length - 1;
  if (errs * 2 > nsym) throw new ReedSolomonError("Too many errors to correct.");
  return errLoc;
}

function correctBlock(block: Uint8Array, nsym: number): Uint8Array {
  if (block.length > 255) throw new ReedSolomonError("Block too long.");
  const synd = syndromes(block, nsym);
  if (synd.every((s) => s === 0)) return block.subarray(0, block.length - nsym);

  const loc = errorLocator(synd, nsym);
  const n = block.length;
  // Chien search: positions whose inverse locator root is a root.
  const errPos: number[] = [];
  const locRev = [...loc].reverse();
  for (let i = 0; i < n; i++) if (polyEval(locRev, pow(2, i)) === 0) errPos.push(n - 1 - i);
  if (errPos.length !== loc.length - 1) throw new ReedSolomonError("Could not locate errors.");

  // Forney: error magnitudes.
  const coefPos = errPos.map((p) => n - 1 - p);
  const X = coefPos.map((c) => pow(2, c));
  // Error evaluator Omega = (S(x) * Lambda(x)) mod x^nsym, with S highest degree first.
  const syndRev = [...synd].reverse();
  const prod = polyMul(syndRev, loc);
  const omega = prod.slice(prod.length - nsym);
  const out = new Uint8Array(block);
  for (let i = 0; i < X.length; i++) {
    const xi = X[i];
    const xiInv = inverse(xi);
    let denom = 1;
    for (let j = 0; j < X.length; j++) if (j !== i) denom = mul(denom, 1 ^ mul(xiInv, X[j]));
    const y = polyEval(omega, xiInv); // first consecutive root 0: e = Omega(X^-1) / prod(1 - X_j / X_i)
    out[errPos[i]] ^= div(y, denom);
  }
  if (!syndromes(out, nsym).every((s) => s === 0)) throw new ReedSolomonError("Could not correct the errors.");
  return out.subarray(0, n - nsym);
}

const BLOCK = 255;

export function rsEncodedLen(dataLen: number, nsym: number): number {
  if (nsym === 0) return dataLen;
  return dataLen + Math.ceil(dataLen / (BLOCK - nsym)) * nsym;
}

export function rsMaxDataLen(encodedLen: number, nsym: number): number {
  if (nsym === 0) return encodedLen;
  const full = Math.floor(encodedLen / BLOCK);
  const rest = encodedLen % BLOCK;
  return full * (BLOCK - nsym) + Math.max(0, rest - nsym);
}

export function rsEncode(data: Uint8Array, nsym: number): Uint8Array {
  if (nsym === 0) return data.slice();
  const out = new Uint8Array(rsEncodedLen(data.length, nsym));
  const per = BLOCK - nsym;
  let o = 0;
  for (let i = 0; i < data.length; i += per) {
    const enc = encodeBlock(data.subarray(i, i + per), nsym);
    out.set(enc, o);
    o += enc.length;
  }
  return out;
}

export function rsDecode(data: Uint8Array, nsym: number): Uint8Array {
  if (nsym === 0) return data.slice();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let i = 0; i < data.length; i += BLOCK) {
    const block = data.subarray(i, i + BLOCK);
    if (block.length <= nsym) throw new ReedSolomonError("Truncated block.");
    const dec = correctBlock(block, nsym);
    parts.push(dec);
    total += dec.length;
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
