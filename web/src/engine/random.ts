/**
 * NumPy-compatible randomness: SeedSequence, PCG64, Generator.shuffle and
 * Generator.integers, reproduced bit for bit.
 *
 * The Python engine picks carriers with `np.random.Generator(PCG64(seed)).shuffle`,
 * so the browser must produce exactly the same permutation. 128-bit arithmetic
 * uses eight 16-bit limbs held in plain numbers, which is far faster than BigInt.
 */

const MASK32 = 0xffffffff;

// ---------------------------------------------------------------- SeedSequence

const INIT_A = 0x43b0d7e5;
const MULT_A = 0x931e8875;
const INIT_B = 0x8b51f9dd;
const MULT_B = 0x58f38ded;
const MIX_MULT_L = 0xca01f9dd;
const MIX_MULT_R = 0x4973f715;
const POOL_SIZE = 4;

/** Split a non-negative integer into 32-bit words, least significant first. */
function toWords(n: bigint): number[] {
  if (n < 0n) throw new RangeError("Seed must be non-negative.");
  if (n === 0n) return [0];
  const words: number[] = [];
  while (n > 0n) {
    words.push(Number(n & 0xffffffffn));
    n >>= 32n;
  }
  return words;
}

/** The 4 x 64-bit state NumPy's SeedSequence(seed).generate_state(4, uint64) returns, as 8 words (low word first). */
export function seedSequenceState(seed: bigint, nWords64 = 4): Uint32Array {
  const entropy = toWords(seed);
  let hashConst = INIT_A;
  const hashmix = (value: number): number => {
    value = (value ^ hashConst) >>> 0;
    hashConst = Math.imul(hashConst, MULT_A) >>> 0;
    value = Math.imul(value, hashConst) >>> 0;
    return (value ^ (value >>> 16)) >>> 0;
  };
  const mix = (x: number, y: number): number => {
    const r = (Math.imul(MIX_MULT_L, x) - Math.imul(MIX_MULT_R, y)) >>> 0;
    return (r ^ (r >>> 16)) >>> 0;
  };

  const pool = new Array<number>(POOL_SIZE);
  for (let i = 0; i < POOL_SIZE; i++) pool[i] = hashmix(i < entropy.length ? entropy[i] : 0);
  for (let src = 0; src < POOL_SIZE; src++)
    for (let dst = 0; dst < POOL_SIZE; dst++) if (src !== dst) pool[dst] = mix(pool[dst], hashmix(pool[src]));
  for (let src = POOL_SIZE; src < entropy.length; src++)
    for (let dst = 0; dst < POOL_SIZE; dst++) pool[dst] = mix(pool[dst], hashmix(entropy[src]));

  let hc = INIT_B;
  const out = new Uint32Array(nWords64 * 2);
  for (let i = 0; i < out.length; i++) {
    let v = (pool[i % POOL_SIZE] ^ hc) >>> 0;
    hc = Math.imul(hc, MULT_B) >>> 0;
    v = Math.imul(v, hc) >>> 0;
    out[i] = (v ^ (v >>> 16)) >>> 0;
  }
  return out;
}

// ---------------------------------------------------------------------- PCG64

// Multiplier 0x2360ED051FC65DA4_4385DF649FCCF645, written out limb by limb in step().

/** NumPy's PCG64 (XSL-RR output), seeded the way `PCG64(int)` seeds it. */
export class Pcg64 {
  // State and increment as 16-bit limbs, least significant first. Plain fields keep the hot loop fast.
  private s0 = 0; private s1 = 0; private s2 = 0; private s3 = 0;
  private s4 = 0; private s5 = 0; private s6 = 0; private s7 = 0;
  private i0 = 0; private i1 = 0; private i2 = 0; private i3 = 0;
  private i4 = 0; private i5 = 0; private i6 = 0; private i7 = 0;
  private hasHalf = false;
  private half = 0;
  /** Output of the last next64(): high and low 32 bits. */
  hi = 0;
  lo = 0;

  constructor(seed: bigint) {
    const w = seedSequenceState(seed); // uint64 words v0..v3, each as (lo, hi) uint32
    const u64 = (k: number) => [w[2 * k], w[2 * k + 1]] as const; // [lo32, hi32]
    // initstate = v0 << 64 | v1 ; initseq = v2 << 64 | v3
    const initstate = limbs128(u64(0), u64(1));
    const initseq = limbs128(u64(2), u64(3));
    // inc = (initseq << 1) | 1
    const inc = new Array<number>(8);
    let carry = 0;
    for (let i = 0; i < 8; i++) {
      const v = initseq[i] * 2 + carry;
      inc[i] = v & 0xffff;
      carry = v >>> 16;
    }
    inc[0] |= 1;
    [this.i0, this.i1, this.i2, this.i3, this.i4, this.i5, this.i6, this.i7] = inc;
    this.step();
    const st = add128([this.s0, this.s1, this.s2, this.s3, this.s4, this.s5, this.s6, this.s7], initstate);
    [this.s0, this.s1, this.s2, this.s3, this.s4, this.s5, this.s6, this.s7] = st;
    this.step();
  }

  private step(): void {
    // s = s * MULT + inc (mod 2^128), unrolled over 16-bit limbs; column sums stay below 2^37.
    const s0 = this.s0, s1 = this.s1, s2 = this.s2, s3 = this.s3, s4 = this.s4, s5 = this.s5, s6 = this.s6, s7 = this.s7;
    let v: number, c: number;
    v = s0 * 0xf645 + this.i0;
    c = (v / 65536) | 0;
    this.s0 = v - c * 65536;
    v = s0 * 0x9fcc + s1 * 0xf645 + this.i1 + c;
    c = (v / 65536) | 0;
    this.s1 = v - c * 65536;
    v = s0 * 0xdf64 + s1 * 0x9fcc + s2 * 0xf645 + this.i2 + c;
    c = (v / 65536) | 0;
    this.s2 = v - c * 65536;
    v = s0 * 0x4385 + s1 * 0xdf64 + s2 * 0x9fcc + s3 * 0xf645 + this.i3 + c;
    c = (v / 65536) | 0;
    this.s3 = v - c * 65536;
    v = s0 * 0x5da4 + s1 * 0x4385 + s2 * 0xdf64 + s3 * 0x9fcc + s4 * 0xf645 + this.i4 + c;
    c = (v / 65536) | 0;
    this.s4 = v - c * 65536;
    v = s0 * 0x1fc6 + s1 * 0x5da4 + s2 * 0x4385 + s3 * 0xdf64 + s4 * 0x9fcc + s5 * 0xf645 + this.i5 + c;
    c = (v / 65536) | 0;
    this.s5 = v - c * 65536;
    v = s0 * 0xed05 + s1 * 0x1fc6 + s2 * 0x5da4 + s3 * 0x4385 + s4 * 0xdf64 + s5 * 0x9fcc + s6 * 0xf645 + this.i6 + c;
    c = (v / 65536) | 0;
    this.s6 = v - c * 65536;
    v = s0 * 0x2360 + s1 * 0xed05 + s2 * 0x1fc6 + s3 * 0x5da4 + s4 * 0x4385 + s5 * 0xdf64 + s6 * 0x9fcc + s7 * 0xf645 + this.i7 + c;
    this.s7 = (v - ((v / 65536) | 0) * 65536) | 0;
  }

  /** Advance and set `hi`/`lo` to the next 64-bit output. */
  next64(): void {
    this.step();
    // xored = (state >> 64) ^ (state & mask64), rotated right by state >> 122.
    const xHi = ((this.s7 << 16) | this.s6) ^ ((this.s3 << 16) | this.s2);
    const xLo = ((this.s5 << 16) | this.s4) ^ ((this.s1 << 16) | this.s0);
    const rot = this.s7 >>> 10; // top 6 bits
    if (rot === 0) {
      this.hi = xHi >>> 0;
      this.lo = xLo >>> 0;
    } else if (rot < 32) {
      this.lo = ((xLo >>> rot) | (xHi << (32 - rot))) >>> 0;
      this.hi = ((xHi >>> rot) | (xLo << (32 - rot))) >>> 0;
    } else if (rot === 32) {
      this.lo = xHi >>> 0;
      this.hi = xLo >>> 0;
    } else {
      const r = rot - 32;
      this.lo = ((xHi >>> r) | (xLo << (32 - r))) >>> 0;
      this.hi = ((xLo >>> r) | (xHi << (32 - r))) >>> 0;
    }
  }

  /** NumPy's next_uint32: the low half of a 64-bit output, then its high half. */
  nextUint32(): number {
    if (this.hasHalf) {
      this.hasHalf = false;
      return this.half;
    }
    this.next64();
    this.hasHalf = true;
    this.half = this.hi;
    return this.lo;
  }

  /** NumPy's random_interval(max): uniform in [0, max], by masked rejection. max < 2^32. */
  interval(max: number): number {
    if (max === 0) return 0;
    let mask = max;
    mask |= mask >>> 1;
    mask |= mask >>> 2;
    mask |= mask >>> 4;
    mask |= mask >>> 8;
    mask |= mask >>> 16;
    mask >>>= 0;
    let v: number;
    do v = (this.nextUint32() & mask) >>> 0;
    while (v > max);
    return v;
  }

  /** NumPy's Generator.integers(0, high, dtype=int64) for high <= 2^32 (Lemire's method). */
  integer(high: number): number {
    const rng = high - 1;
    if (rng === 0) return 0;
    const excl = high;
    let m = this.nextUint32() * excl; // < 2^64, but only the split matters
    let leftover = m % 4294967296;
    if (leftover < excl) {
      const threshold = (MASK32 - rng) % excl;
      while (leftover < threshold) {
        m = this.nextUint32() * excl;
        leftover = m % 4294967296;
      }
    }
    return Math.floor(m / 4294967296);
  }
}

/**
 * `integer()` above needs the exact 64-bit product of two 32-bit numbers. With
 * high <= 2^21 the product stays under 2^53, so doubles are exact; the engine
 * only asks for high = 128. Guard it.
 */
const MAX_EXACT_HIGH = 2 ** 21;

function limbs128(hiWord: readonly [number, number], loWord: readonly [number, number]): number[] {
  // value = hiWord << 64 | loWord ; each word is [lo32, hi32]
  const out = new Array<number>(8);
  const words = [loWord[0], loWord[1], hiWord[0], hiWord[1]];
  for (let i = 0; i < 4; i++) {
    out[2 * i] = words[i] & 0xffff;
    out[2 * i + 1] = words[i] >>> 16;
  }
  return out;
}

function add128(a: number[], b: number[]): number[] {
  const out = new Array<number>(8);
  let carry = 0;
  for (let i = 0; i < 8; i++) {
    const v = a[i] + b[i] + carry;
    out[i] = v & 0xffff;
    carry = v >>> 16;
  }
  return out;
}

/** `np.random.Generator(PCG64(seed))` with the two methods the engine uses. */
export class Generator {
  readonly bits: Pcg64;
  constructor(seed: bigint) {
    this.bits = new Pcg64(seed);
  }

  /** In-place Fisher-Yates shuffle, identical to Generator.shuffle on a 1-D array. */
  shuffle(a: Uint32Array): void {
    const g = this.bits;
    for (let i = a.length - 1; i > 0; i--) {
      const j = g.interval(i);
      const t = a[j];
      a[j] = a[i];
      a[i] = t;
    }
  }

  /** Generator.integers(0, high, size=n, dtype=int64). */
  integers(high: number, n: number): number[] {
    if (high > MAX_EXACT_HIGH) throw new RangeError("integers(): high too large for exact arithmetic.");
    const out = new Array<number>(n);
    for (let i = 0; i < n; i++) out[i] = this.bits.integer(high);
    return out;
  }
}

/** Big-endian bytes to a non-negative bigint (Python's int.from_bytes(..., "big")). */
export function bytesToBigInt(bytes: Uint8Array): bigint {
  let v = 0n;
  for (const b of bytes) v = (v << 8n) | BigInt(b);
  return v;
}
