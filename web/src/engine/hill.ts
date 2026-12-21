/**
 * HILL embedding costs (Li et al., 2014), as in the Python stealth mode: low in
 * busy texture, high in smooth areas. Only the sender uses them, so they need
 * not match Python to the last bit.
 */
import { boxMean, channel, type RgbImage } from "./image";

const KB = [-1, 2, -1, 2, -4, 2, -1, 2, -1];

export function hillCosts(img: RgbImage, c: number): Float64Array {
  const h = img.height;
  const w = img.width;
  const x = channel(img, c);
  const sym = (i: number, n: number) => (i < 0 ? -i - 1 : i >= n ? 2 * n - i - 1 : i);
  const residual = new Float64Array(h * w);
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      let s = 0;
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) s += KB[a * 3 + b] * x[sym(i + a - 1, h) * w + sym(j + b - 1, w)];
      residual[i * w + j] = Math.abs(s);
    }
  const local = boxMean(residual, h, w, 3);
  for (let i = 0; i < local.length; i++) local[i] = 1 / (local[i] + 1e-10);
  return boxMean(local, h, w, 15);
}
