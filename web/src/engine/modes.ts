/**
 * The four embedding modes, ported from engine/src/hideinhue/modes. Readers must
 * agree with Python exactly; writers only need to produce images that Python
 * (and this port) read back, so they keep the same strategy without needing the
 * same random choices.
 */
import { floorMod, roundHalfEven, type RgbImage } from "./image";
import { hillCosts } from "./hill";
import * as stc from "./stc";

export type Coin = () => number; // returns 0 or 1

export interface Mode {
  id: number;
  name: ModeName;
  defaultNsym: number;
  repeat: number;
  exact: boolean;
  coded: boolean;
  nCarriers(img: RgbImage): number;
  read(img: RgbImage, idx: ArrayLike<number>): Uint8Array;
  write(img: RgbImage, idx: ArrayLike<number>, bits: Uint8Array, coin: Coin): void;
}

export interface CodedMode extends Mode {
  headerCarriers(headerBits: number): number;
  maxBodyBits(nCarriers: number, headerBits: number): number;
  embedCoded(img: RgbImage, order: Uint32Array, headerBits: Uint8Array, bodyBits: Uint8Array, coin: Coin): number;
  extractHeader(img: RgbImage, order: Uint32Array, headerBits: number): Uint8Array;
  extractBody(img: RgbImage, order: Uint32Array, headerBits: number, bodyBits: number): Uint8Array;
}

export type ModeName = "lsbm" | "stealth" | "qim" | "robust";

// ---------------------------------------------------------------- shared QIM

export function qimDecide(x: number, step: number): number {
  const half = step / 2;
  const d0 = Math.abs(floorMod(x + half, step) - half);
  const d1 = Math.abs(floorMod(x, step) - half);
  return d1 < d0 ? 1 : 0;
}

export function qimTarget(x: number, bit: number, step: number, lo?: number, hi?: number): number {
  const offset = bit * (step / 2);
  let t = roundHalfEven((x - offset) / step) * step + offset;
  if (lo !== undefined && t < lo) t += step;
  if (hi !== undefined && t > hi) t -= step;
  return t;
}

// ----------------------------------------------------------------------- lsbm

/** ±1 change toward the wanted parity, kept inside 0..255. */
function plusMinusOne(v: number, coin: Coin): number {
  if (v === 0) return 1;
  if (v === 255) return 254;
  return coin() ? v + 1 : v - 1;
}

export const lsbm: Mode = {
  id: 1,
  name: "lsbm",
  defaultNsym: 8,
  repeat: 1,
  exact: true,
  coded: false,
  nCarriers: (img) => img.data.length,
  read(img, idx) {
    const out = new Uint8Array(idx.length);
    for (let i = 0; i < idx.length; i++) out[i] = img.data[idx[i]] & 1;
    return out;
  },
  write(img, idx, bits, coin) {
    const d = img.data;
    for (let i = 0; i < idx.length; i++) {
      const p = idx[i];
      if ((d[p] & 1) !== bits[i]) d[p] = plusMinusOne(d[p], coin);
    }
  },
};

// --------------------------------------------------------------------- stealth

export const HEADER_W = 8;
export const MIN_W = 4;

export const stealth: CodedMode = {
  ...lsbm,
  id: 4,
  name: "stealth",
  coded: true,
  write() {
    throw new Error("Stealth mode writes through embedCoded().");
  },
  headerCarriers: (headerBits) => headerBits * HEADER_W,
  maxBodyBits(n, headerBits) {
    return Math.max(0, Math.floor((n - this.headerCarriers(headerBits)) / MIN_W));
  },
  embedCoded(img, order, headerBits, bodyBits, coin) {
    const n = order.length;
    const hc = this.headerCarriers(headerBits.length);
    const w = Math.floor((n - hc) / bodyBits.length);
    if (w < MIN_W) throw new Error("Payload too large for stealth mode.");
    const used = hc + bodyBits.length * w;

    // Costs only guide the sender, so single precision is plenty and halves the memory.
    const channels = [0, 1, 2].map((c) => hillCosts(img, c));
    const x = new Uint8Array(used);
    const cost = new Float32Array(used);
    for (let i = 0; i < used; i++) {
      const p = order[i];
      x[i] = img.data[p] & 1;
      cost[i] = channels[p % 3][(p / 3) | 0];
    }
    const yHead = stc.embed(x.subarray(0, hc), cost.subarray(0, hc), headerBits, HEADER_W);
    const yBody = stc.embed(x.subarray(hc), cost.subarray(hc), bodyBits, w);
    for (let i = 0; i < used; i++) {
      const y = i < hc ? yHead[i] : yBody[i - hc];
      if (y !== x[i]) img.data[order[i]] = plusMinusOne(img.data[order[i]], coin);
    }
    return used;
  },
  extractHeader(img, order, headerBits) {
    const hc = this.headerCarriers(headerBits);
    return stc.extract(lsbm.read(img, order.subarray(0, hc)), headerBits, HEADER_W);
  },
  extractBody(img, order, headerBits, bodyBits) {
    const hc = this.headerCarriers(headerBits);
    const w = Math.floor((order.length - hc) / bodyBits);
    if (w < MIN_W) throw new Error("Declared length exceeds image.");
    return stc.extract(lsbm.read(img, order.subarray(hc, hc + bodyBits * w)), bodyBits, w);
  },
};

// ------------------------------------------------------------------ luma QIM

const WR = 0.299;
const WG = 0.587;
const WB = 0.114;
const LUMA_STEP = 8;

const luma = (r: number, g: number, b: number) => r * WR + g * WG + b * WB;

function fixPixel(px: number[], target: number, bit: number): number[] {
  const W = [WR, WG, WB];
  let v = px.slice();
  for (let it = 0; it < 4; it++) {
    const need = target - luma(v[0], v[1], v[2]);
    if (Math.abs(need) < 1e-9) break;
    const free = v.map((c) => (need > 0 ? c < 255 : c > 0));
    const w = W.reduce((s, wc, i) => s + (free[i] ? wc : 0), 0);
    if (w === 0) break;
    v = v.map((c, i) => Math.min(255, Math.max(0, free[i] ? c + need / w : c)));
  }
  const out = v.map(roundHalfEven);
  for (const c of [1, 0, 2]) {
    for (let k = 0; k < 3; k++) {
      const y = luma(out[0], out[1], out[2]);
      if (qimDecide(y, LUMA_STEP) === bit) return out;
      const dir = target > y ? 1 : -1;
      if (out[c] + dir >= 0 && out[c] + dir <= 255) out[c] += dir;
    }
  }
  return out;
}

export const qim: Mode = {
  id: 2,
  name: "qim",
  defaultNsym: 8,
  repeat: 1,
  exact: true,
  coded: false,
  nCarriers: (img) => img.width * img.height,
  read(img, idx) {
    const d = img.data;
    const out = new Uint8Array(idx.length);
    for (let i = 0; i < idx.length; i++) {
      const p = idx[i] * 3;
      out[i] = qimDecide(luma(d[p], d[p + 1], d[p + 2]), LUMA_STEP);
    }
    return out;
  },
  write(img, idx, bits) {
    const d = img.data;
    for (let i = 0; i < idx.length; i++) {
      const p = idx[i] * 3;
      const rgb = [d[p], d[p + 1], d[p + 2]];
      const y = luma(rgb[0], rgb[1], rgb[2]);
      const target = qimTarget(y, bits[i], LUMA_STEP, 0, 255);
      const shifted = rgb.map((c) => c + (target - y));
      let next = shifted.map((c) => Math.min(255, Math.max(0, roundHalfEven(c))));
      const clipped = shifted.some((c) => c < 0 || c > 255);
      if (clipped || qimDecide(luma(next[0], next[1], next[2]), LUMA_STEP) !== bits[i]) next = fixPixel(rgb, target, bits[i]);
      d[p] = next[0];
      d[p + 1] = next[1];
      d[p + 2] = next[2];
    }
  },
};

// ------------------------------------------------------------- robust (DCT QIM)

const B = 8;
const COEFS: [number, number][] = [[0, 3], [1, 2], [2, 1], [3, 0], [1, 3], [2, 2], [3, 1]];
const K = COEFS.length;
const DCT_STEP = 28;
const PASSES = 4;

/** Orthonormal DCT-II matrix, the transform JPEG uses. C[u][n] at u * 8 + n. */
const C = (() => {
  const c = new Float64Array(B * B);
  for (let u = 0; u < B; u++)
    for (let n = 0; n < B; n++)
      c[u * B + n] = Math.cos((Math.PI * (2 * n + 1) * u) / (2 * B)) * Math.sqrt(2 / B) * (u === 0 ? 1 / Math.SQRT2 : 1);
  return c;
})();

/** Luma of one 8x8 block, 64 values. */
function blockLuma(img: RgbImage, block: number, out: Float64Array): void {
  const bw = Math.floor(img.width / B);
  const by = Math.floor(block / bw) * B;
  const bx = (block % bw) * B;
  for (let j = 0; j < B; j++)
    for (let k = 0; k < B; k++) {
      const p = ((by + j) * img.width + bx + k) * 3;
      out[j * B + k] = luma(img.data[p], img.data[p + 1], img.data[p + 2]);
    }
}

/** DCT coefficient (u, v) of a 64-value block. */
function coef(y: Float64Array, u: number, v: number): number {
  let s = 0;
  for (let j = 0; j < B; j++) {
    let row = 0;
    for (let k = 0; k < B; k++) row += y[j * B + k] * C[v * B + k];
    s += C[u * B + j] * row;
  }
  return s;
}

/** All 64 DCT coefficients of a block, (u, v) at u * 8 + v. */
export function dct2(y: Float64Array): Float64Array {
  const tmp = new Float64Array(B * B);
  const out = new Float64Array(B * B);
  for (let j = 0; j < B; j++)
    for (let v = 0; v < B; v++) {
      let s = 0;
      for (let k = 0; k < B; k++) s += y[j * B + k] * C[v * B + k];
      tmp[j * B + v] = s;
    }
  for (let u = 0; u < B; u++)
    for (let v = 0; v < B; v++) {
      let s = 0;
      for (let j = 0; j < B; j++) s += C[u * B + j] * tmp[j * B + v];
      out[u * B + v] = s;
    }
  return out;
}

export const robust: Mode & { blockCoefficients(img: RgbImage, block: number): Float64Array } = {
  id: 3,
  name: "robust",
  defaultNsym: 64,
  repeat: 1,
  exact: false,
  coded: false,
  nCarriers: (img) => Math.floor(img.height / B) * Math.floor(img.width / B) * K,
  blockCoefficients(img, block) {
    const y = new Float64Array(B * B);
    blockLuma(img, block, y);
    return dct2(y);
  },
  read(img, idx) {
    const y = new Float64Array(B * B);
    const out = new Uint8Array(idx.length);
    let last = -1;
    for (let i = 0; i < idx.length; i++) {
      const block = Math.floor(idx[i] / K);
      const [u, v] = COEFS[idx[i] % K];
      if (block !== last) {
        blockLuma(img, block, y);
        last = block;
      }
      out[i] = qimDecide(coef(y, u, v), DCT_STEP);
    }
    return out;
  },
  write(img, idx, bits) {
    // Group the carriers by block; each block is moved independently.
    const byBlock = new Map<number, number[]>();
    for (let i = 0; i < idx.length; i++) {
      const block = Math.floor(idx[i] / K);
      let list = byBlock.get(block);
      if (!list) byBlock.set(block, (list = []));
      list.push(i);
    }
    const tol = DCT_STEP / 16;
    const y = new Float64Array(B * B);
    const delta = new Float64Array(B * B);
    const bw = Math.floor(img.width / B);
    for (const [block, carriers] of byBlock) {
      const by = Math.floor(block / bw) * B;
      const bx = (block % bw) * B;
      // Move every carrier to the centre of its lattice cell; later passes fix what rounding undid.
      for (let pass = 0; pass < PASSES; pass++) {
        blockLuma(img, block, y);
        delta.fill(0);
        let todo = false;
        for (const i of carriers) {
          const [u, v] = COEFS[idx[i] % K];
          const cur = coef(y, u, v);
          const want = qimTarget(cur, bits[i], DCT_STEP);
          if (Math.abs(want - cur) > tol) {
            delta[u * B + v] += want - cur;
            todo = true;
          }
        }
        if (!todo) break;
        // Inverse DCT of the change: dy = C^T * delta * C.
        for (let j = 0; j < B; j++)
          for (let k = 0; k < B; k++) {
            let s = 0;
            for (let u = 0; u < 4; u++)
              for (let v = 0; v < 4; v++) {
                const dv = delta[u * B + v];
                if (dv) s += C[u * B + j] * dv * C[v * B + k];
              }
            const p = ((by + j) * img.width + bx + k) * 3;
            for (let c = 0; c < 3; c++) img.data[p + c] = Math.min(255, Math.max(0, roundHalfEven(img.data[p + c] + s)));
          }
      }
    }
  },
};

/** In the order the Python engine tries them when no mode is given. */
export const MODES: Mode[] = [lsbm, stealth, qim, robust];
export const MODES_BY_NAME = Object.fromEntries(MODES.map((m) => [m.name, m])) as Record<ModeName, Mode>;

export const isCoded = (m: Mode): m is CodedMode => m.coded;
