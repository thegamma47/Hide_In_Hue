/// <reference lib="webworker" />
/**
 * Runs the engine off the main thread, so the page stays responsive while keys
 * are derived and pictures are searched. Nothing here talks to the network.
 */
import { MAX_COVER_PIXELS, decodeImage, encodePng } from "./browser";
import { capacity, CapacityError, embed, extract, ExtractError, type Progress } from "./core";
import { DEFAULT_KDF, deriveEncryptionKey } from "./crypto";
import type { Payload } from "./framing";
import type { RgbImage } from "./image";
import { psnr, ssim } from "./metrics";
import { MODES, type ModeName } from "./modes";

export type Request =
  | { id: number; op: "load"; file: Blob }
  | { id: number; op: "hide"; payload: Payload; passphrase: string; mode: ModeName }
  | { id: number; op: "open"; file: Blob; passphrase: string; mode?: ModeName }
  | { id: number; op: "argon2"; password: string; salt: Uint8Array };

export type Loaded = { width: number; height: number; scaledFrom?: [number, number]; capacity: Record<ModeName, number> };
export type Hidden = { png: Blob; width: number; height: number; psnr: number; ssim: number };
export type Opened = { payload: Payload; mode: ModeName };

export type Reply =
  | { id: number; ok: Loaded | Hidden | Opened | Uint8Array }
  | { id: number; progress: Parameters<Progress>[0] }
  | { id: number; error: string; kind: "capacity" | "nothing" | "other" };

let cover: RgbImage | null = null;

const post = (r: Reply) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(r);

self.onmessage = async (e: MessageEvent<Request>) => {
  const req = e.data;
  const onProgress: Progress = (stage) => post({ id: req.id, progress: stage });
  try {
    if (req.op === "load") {
      const { image, scaledFrom } = await decodeImage(req.file, MAX_COVER_PIXELS);
      cover = image;
      const cap = Object.fromEntries(MODES.map((m) => [m.name, capacity(image, m.name)])) as Record<ModeName, number>;
      post({ id: req.id, ok: { width: image.width, height: image.height, scaledFrom, capacity: cap } });
    } else if (req.op === "hide") {
      if (!cover) throw new Error("Choose a picture first.");
      const stego = await embed(cover, req.payload, req.passphrase, req.mode, { onProgress });
      const png = await encodePng(stego);
      post({ id: req.id, ok: { png, width: stego.width, height: stego.height, psnr: psnr(cover, stego), ssim: ssim(cover, stego) } });
    } else if (req.op === "argon2") {
      post({ id: req.id, ok: await deriveEncryptionKey(req.password, req.salt, DEFAULT_KDF) });
    } else {
      const { image } = await decodeImage(req.file);
      post({ id: req.id, ok: await extract(image, req.passphrase, { mode: req.mode, onProgress }) });
    }
  } catch (err) {
    const kind = err instanceof CapacityError ? "capacity" : err instanceof ExtractError ? "nothing" : "other";
    const message = err instanceof Error ? err.message : String(err);
    post({ id: req.id, error: kind === "other" && /decode|source image/i.test(message) ? "That file is not a picture this browser can read." : message, kind });
  }
};
