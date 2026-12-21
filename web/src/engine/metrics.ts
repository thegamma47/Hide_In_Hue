/** Picture quality after hiding: PSNR, and SSIM as scikit-image computes it (7 x 7 window). */
import { boxMean, channel, type RgbImage } from "./image";

export function psnr(a: RgbImage, b: RgbImage): number {
  let se = 0;
  for (let i = 0; i < a.data.length; i++) {
    const d = a.data[i] - b.data[i];
    se += d * d;
  }
  const mse = se / a.data.length;
  return mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse);
}

export function ssim(a: RgbImage, b: RgbImage): number {
  const { width: w, height: h } = a;
  const win = 7;
  const np = win * win;
  const covNorm = np / (np - 1);
  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;
  const pad = (win - 1) / 2;
  let total = 0;
  for (let c = 0; c < 3; c++) {
    const x = channel(a, c);
    const y = channel(b, c);
    const xx = x.map((v) => v * v);
    const yy = y.map((v) => v * v);
    const xy = x.map((v, i) => v * y[i]);
    const [ux, uy, uxx, uyy, uxy] = [x, y, xx, yy, xy].map((m) => boxMean(m, h, w, win));
    let sum = 0;
    let count = 0;
    for (let i = pad; i < h - pad; i++)
      for (let j = pad; j < w - pad; j++) {
        const k = i * w + j;
        const vx = covNorm * (uxx[k] - ux[k] * ux[k]);
        const vy = covNorm * (uyy[k] - uy[k] * uy[k]);
        const vxy = covNorm * (uxy[k] - ux[k] * uy[k]);
        const s =
          ((2 * ux[k] * uy[k] + c1) * (2 * vxy + c2)) / ((ux[k] * ux[k] + uy[k] * uy[k] + c1) * (vx + vy + c2));
        sum += s;
        count++;
      }
    total += sum / count;
  }
  return total / 3;
}
