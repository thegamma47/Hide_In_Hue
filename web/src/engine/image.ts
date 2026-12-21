/** Images as packed 8-bit RGB, row by row: the layout of a NumPy (H, W, 3) uint8 array. */
export type RgbImage = { width: number; height: number; data: Uint8Array };

export function cloneImage(img: RgbImage): RgbImage {
  return { width: img.width, height: img.height, data: img.data.slice() };
}

/** NumPy's np.round: halves go to the nearest even integer. */
export function roundHalfEven(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}

/** Python's % for floats: the result has the sign of the divisor. */
export function floorMod(a: number, m: number): number {
  const r = a % m;
  return r !== 0 && r < 0 !== m < 0 ? r + m : r;
}

/** Index into a symmetric-padded line ("abc|cba" at the edges), like np.pad(mode="symmetric"). */
function sym(i: number, n: number): number {
  const p = 2 * n;
  i = ((i % p) + p) % p;
  return i < n ? i : p - 1 - i;
}

/** Mean over a size x size window around each value, with symmetric edges. */
export function boxMean(x: Float64Array, h: number, w: number, size: number): Float64Array {
  const r = size >> 1;
  // Horizontal then vertical running sums over the padded index space.
  const tmp = new Float64Array(h * w);
  for (let i = 0; i < h; i++) {
    const row = i * w;
    let s = 0;
    for (let k = -r; k <= r; k++) s += x[row + sym(k, w)];
    tmp[row] = s;
    for (let j = 1; j < w; j++) {
      s += x[row + sym(j + r, w)] - x[row + sym(j - r - 1, w)];
      tmp[row + j] = s;
    }
  }
  const out = new Float64Array(h * w);
  const area = size * size;
  for (let j = 0; j < w; j++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[sym(k, h) * w + j];
    out[j] = s / area;
    for (let i = 1; i < h; i++) {
      s += tmp[sym(i + r, h) * w + j] - tmp[sym(i - r - 1, h) * w + j];
      out[i * w + j] = s / area;
    }
  }
  return out;
}

/** One colour channel as floats. */
export function channel(img: RgbImage, c: number): Float64Array {
  const n = img.width * img.height;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = img.data[i * 3 + c];
  return out;
}
