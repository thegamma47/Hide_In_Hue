/**
 * Syndrome-trellis codes (Filler, Judas and Fridrich, 2011), ported from
 * engine/src/hideinhue/modes/stc.py. The submatrix comes from the same seeded
 * NumPy generator, so both engines use the same code.
 */
import { Generator } from "./random";

export const H = 7;
const INF = 1e300;

const submatrices = new Map<number, Int32Array>();

/** Columns of the h x w submatrix as h-bit integers. */
export function submatrix(w: number, h = H): Int32Array {
  const key = h * 1_000_000 + w;
  let cols = submatrices.get(key);
  if (!cols) {
    const raw = new Generator(BigInt(1_000_003 * h + w)).integers(1 << h, w);
    cols = Int32Array.from(raw, (c) => c | 1 | (1 << (h - 1)));
    submatrices.set(key, cols);
  }
  return cols;
}

/** Stego bits for the first msg.length * w cover bits, minimising the total cost of flips. */
export function embed(x: Uint8Array, rho: Float32Array | Float64Array, msg: Uint8Array, w: number, h = H): Uint8Array {
  const m = msg.length;
  const n = m * w;
  if (n > x.length) throw new Error("Not enough carriers.");
  const cols = submatrix(w, h);
  const states = 1 << h;
  const words = Math.ceil(states / 32);
  const path = new Uint32Array(n * words);
  let wght = new Float64Array(states).fill(INF);
  let next = new Float64Array(states);
  wght[0] = 0;

  let idx = 0;
  for (let i = 0; i < m; i++) {
    const mask = (1 << Math.min(h, m - i)) - 1;
    for (let j = 0; j < w; j++) {
      const col = cols[j] & mask;
      const c = rho[idx];
      const c0 = x[idx] === 1 ? c : 0; // cost of outputting 0
      const c1 = x[idx] === 0 ? c : 0; // cost of outputting 1
      const base = idx * words;
      if (col === 0) {
        // This column can't change the state: keep the cheaper output bit in place.
        const better1 = c1 < c0;
        for (let k = 0; k < states; k++) {
          next[k] = wght[k] + (better1 ? c1 : c0);
          if (better1) path[base + (k >>> 5)] |= 1 << (k & 31);
        }
      } else {
        // States k and k ^ col feed each other, so handle them as a pair.
        for (let k = 0; k < states; k++) {
          const k2 = k ^ col;
          if (k2 < k) continue;
          const a = wght[k];
          const b = wght[k2];
          const a0 = a + c0;
          const b1 = b + c1;
          if (b1 < a0) {
            next[k] = b1;
            path[base + (k >>> 5)] |= 1 << (k & 31);
          } else next[k] = a0;
          const b0 = b + c0;
          const a1 = a + c1;
          if (a1 < b0) {
            next[k2] = a1;
            path[base + (k2 >>> 5)] |= 1 << (k2 & 31);
          } else next[k2] = b0;
        }
      }
      [wght, next] = [next, wght];
      idx++;
    }
    const b = msg[i];
    const half = states >> 1;
    for (let k = 0; k < half; k++) next[k] = wght[2 * k + b];
    for (let k = half; k < states; k++) next[k] = INF;
    [wght, next] = [next, wght];
  }
  if (wght[0] >= INF) throw new Error("No valid embedding found.");

  const y = new Uint8Array(n);
  let state = 0;
  idx = n - 1;
  for (let i = m - 1; i >= 0; i--) {
    state = 2 * state + msg[i];
    const mask = (1 << Math.min(h, m - i)) - 1;
    for (let j = w - 1; j >= 0; j--) {
      const bit = (path[idx * words + (state >>> 5)] >>> (state & 31)) & 1;
      y[idx] = bit;
      if (bit) state ^= cols[j] & mask;
      idx--;
    }
  }
  return y;
}

/** Message bits H * y from the first m * w stego bits. */
export function extract(y: Uint8Array, m: number, w: number, h = H): Uint8Array {
  const cols = submatrix(w, h);
  const out = new Uint8Array(m);
  let state = 0;
  let idx = 0;
  for (let i = 0; i < m; i++) {
    const mask = (1 << Math.min(h, m - i)) - 1;
    for (let j = 0; j < w; j++) {
      if (y[idx]) state ^= cols[j] & mask;
      idx++;
    }
    out[i] = state & 1;
    state >>= 1;
  }
  return out;
}
