/**
 * Decoding and encoding pictures in the browser without changing a single value.
 *
 * Colour management and alpha premultiplication would both alter pixel values,
 * which destroys hidden bits, so they are switched off. PNG output from a canvas
 * is lossless for opaque pixels.
 */
import type { RgbImage } from "./image";

/** Larger covers are scaled down before hiding: it keeps time, memory and the PNG size reasonable. */
export const MAX_COVER_PIXELS = 3_000_000;

export async function decodeImage(blob: Blob, maxPixels?: number): Promise<{ image: RgbImage; scaledFrom?: [number, number] }> {
  const opts: ImageBitmapOptions = { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "from-image" };
  let bitmap = await createImageBitmap(blob, opts);
  let scaledFrom: [number, number] | undefined;
  if (maxPixels && bitmap.width * bitmap.height > maxPixels) {
    const s = Math.sqrt(maxPixels / (bitmap.width * bitmap.height));
    scaledFrom = [bitmap.width, bitmap.height];
    const resizeWidth = Math.max(8, Math.floor(bitmap.width * s));
    const resizeHeight = Math.max(8, Math.floor(bitmap.height * s));
    bitmap.close();
    bitmap = await createImageBitmap(blob, { ...opts, resizeWidth, resizeHeight, resizeQuality: "high" });
  }
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { colorSpace: "srgb", willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const rgba = ctx.getImageData(0, 0, width, height, { colorSpace: "srgb" }).data;
  const data = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    data[i] = rgba[j];
    data[i + 1] = rgba[j + 1];
    data[i + 2] = rgba[j + 2];
  }
  return { image: { width, height, data }, scaledFrom };
}

export async function encodePng(img: RgbImage): Promise<Blob> {
  const canvas = new OffscreenCanvas(img.width, img.height);
  const ctx = canvas.getContext("2d", { colorSpace: "srgb" })!;
  const rgba = new ImageData(img.width, img.height, { colorSpace: "srgb" });
  for (let i = 0, j = 0; i < img.data.length; i += 3, j += 4) {
    rgba.data[j] = img.data[i];
    rgba.data[j + 1] = img.data[i + 1];
    rgba.data[j + 2] = img.data[i + 2];
    rgba.data[j + 3] = 255;
  }
  ctx.putImageData(rgba, 0, 0);
  return canvas.convertToBlob({ type: "image/png" });
}
