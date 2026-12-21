import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { capacity, carrierOrder, embed, extract, ExtractError } from "../src/engine/core";
import { deriveEncryptionKey, derivePositionSeed } from "../src/engine/crypto";
import { hillCosts } from "../src/engine/hill";
import type { RgbImage } from "../src/engine/image";
import { robust, MODES, type ModeName } from "../src/engine/modes";
import { psnr, ssim } from "../src/engine/metrics";
import * as stc from "../src/engine/stc";
import fx from "./fixtures.json";

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const image = (h: number, w: number, rgb: string): RgbImage => ({ width: w, height: h, data: bytes(rgb) });
const FAST = { timeCost: fx.argon2.fast.time, memoryKib: fx.argon2.fast.memory_kib, parallelism: 1 };

describe("keys and carrier order", () => {
  it("Argon2id matches", async () => {
    expect(hex(await derivePositionSeed(fx.argon2.passphrase, FAST))).toBe(fx.argon2.position_seed);
    const salt = new Uint8Array(Buffer.from(fx.argon2.key_salt, "hex"));
    expect(hex(await deriveEncryptionKey(fx.argon2.passphrase, salt, FAST))).toBe(fx.argon2.key);
  });

  it("carrier order matches", async () => {
    const c = fx.carrier_order;
    const order = await carrierOrder(new Uint8Array(Buffer.from(fx.argon2.position_seed, "hex")), c.n, c.mode);
    expect(Array.from(order.slice(0, 30))).toEqual(c.head);
    expect(createHash("sha256").update(new Uint8Array(order.buffer)).digest("hex")).toBe(c.sha256);
  });

  it("STC submatrices match", () => {
    for (const [w, cols] of Object.entries(fx.submatrix)) expect(Array.from(stc.submatrix(Number(w)))).toEqual(cols);
  });
});

describe("transforms", () => {
  it("HILL costs match closely", () => {
    const c = hillCosts(image(fx.hill.h, fx.hill.w, fx.hill.rgb), 0);
    fx.hill.costs_r.forEach((v, k) => expect(Math.abs(c[k * 7] - v) / v).toBeLessThan(1e-12));
  });

  it("DCT coefficients match", () => {
    const img = image(fx.dct.h, fx.dct.w, fx.dct.rgb);
    const got: number[] = [];
    for (let b = 0; b < 4; b++) {
      const d = robust.blockCoefficients(img, b);
      for (let u = 0; u < 4; u++) for (let v = 0; v < 4; v++) got.push(d[u * 8 + v]);
    }
    got.forEach((v, i) => expect(v).toBeCloseTo(fx.dct.coefs[i], 9));
  });

  it("PSNR and SSIM match", () => {
    const a = image(fx.dct.h, fx.dct.w, fx.dct.rgb);
    const b = image(fx.dct.h, fx.dct.w, fx.metrics.other);
    expect(psnr(a, b)).toBeCloseTo(fx.metrics.psnr, 9);
    expect(ssim(a, b)).toBeCloseTo(fx.metrics.ssim, 9);
  });

  it("STC embeds and extracts", () => {
    const n = 4000;
    const w = 5;
    const x = Uint8Array.from({ length: n }, (_, i) => (i * 7919) % 3 === 0 ? 1 : 0);
    const rho = Float64Array.from({ length: n }, (_, i) => 1 + (i % 13));
    const msg = Uint8Array.from({ length: n / w }, (_, i) => (i * 31) % 5 > 2 ? 1 : 0);
    const y = stc.embed(x, rho, msg, w);
    expect(Array.from(stc.extract(y, msg.length, w))).toEqual(Array.from(msg));
  });
});

describe("images made by the Python engine", () => {
  for (const c of fx.stego) {
    it(`opens ${c.mode}`, async () => {
      const res = await extract(image(c.h, c.w, c.rgb), "correct horse", { kdf: FAST });
      expect(res.mode).toBe(c.mode);
      expect(res.payload).toEqual({ kind: "text", text: c.text });
    });
  }

  it("opens a hidden file", async () => {
    const f = fx.file_stego;
    const res = await extract(image(f.h, f.w, f.rgb), "pw", { kdf: FAST });
    expect(res.payload).toEqual({ kind: "file", name: f.name, data: bytes(f.data) });
  });

  it("refuses a wrong passphrase", async () => {
    const c = fx.stego[0];
    await expect(extract(image(c.h, c.w, c.rgb), "wrong horse", { kdf: FAST })).rejects.toThrow(ExtractError);
  });
});

describe("round trip in the browser engine", () => {
  for (const c of fx.stego) {
    it(`${c.mode}`, async () => {
      const cover = image(c.h, c.w, c.cover);
      const text = "Browser-side message ✓";
      const stego = await embed(cover, { kind: "text", text }, "another pass", c.mode as ModeName, { kdf: FAST });
      expect(psnr(cover, stego)).toBeGreaterThan(30);
      const res = await extract(stego, "another pass", { kdf: FAST });
      expect(res).toEqual({ payload: { kind: "text", text }, mode: c.mode });
    });
  }

  it("capacity matches what fits", async () => {
    const c = fx.stego[0];
    const cover = image(c.h, c.w, c.cover);
    for (const m of MODES) expect(capacity(cover, m.name)).toBeGreaterThanOrEqual(0);
    const room = capacity(cover, "lsbm");
    await embed(cover, { kind: "text", text: "x".repeat(room) }, "p", "lsbm", { kdf: FAST });
    await expect(embed(cover, { kind: "text", text: "x".repeat(room + 1) }, "p", "lsbm", { kdf: FAST })).rejects.toThrow(/holds at most/);
  });
});
