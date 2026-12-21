/**
 * Images hidden by the browser engine must open in the Python engine.
 * Needs Python with the engine installed; set HIH_INTEROP=1 to make a missing
 * Python a failure instead of a skip (CI does).
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { embed } from "../src/engine/core";
import type { ModeName } from "../src/engine/modes";
import fx from "./fixtures.json";

const PYTHON = process.env.PYTHON ?? "python3";
const hasEngine = (() => {
  try {
    execFileSync(PYTHON, ["-c", "import hideinhue"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
if (process.env.HIH_INTEROP && !hasEngine) throw new Error("HIH_INTEROP is set but Python cannot import hideinhue.");

const READ = `
import json, sys
import numpy as np
from hideinhue import crypto, extract
h, w, path, pw = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
img = np.fromfile(path, dtype=np.uint8).reshape(h, w, 3)
p = extract(img, pw, kdf=crypto.KdfParams(time_cost=1, memory_cost_kib=1024, parallelism=1))
print(json.dumps({"kind": p.kind, "name": p.filename, "data": p.data.decode("latin-1")}))
`;

const FAST = { timeCost: 1, memoryKib: 1024, parallelism: 1 };

describe.skipIf(!hasEngine)("Python opens images from the browser engine", () => {
  const dir = mkdtempSync(join(tmpdir(), "hih-interop-"));
  for (const c of fx.stego) {
    it(c.mode, async () => {
      const cover = { width: c.w, height: c.h, data: new Uint8Array(Buffer.from(c.cover, "base64")) };
      const text = `From the browser, ${c.mode} ✓`;
      const stego = await embed(cover, { kind: "text", text }, "pass from js", c.mode as ModeName, { kdf: FAST });
      const path = join(dir, `${c.mode}.rgb`);
      writeFileSync(path, stego.data);
      const out = JSON.parse(execFileSync(PYTHON, ["-c", READ, String(c.h), String(c.w), path, "pass from js"]).toString());
      expect(out.kind).toBe(0);
      expect(Buffer.from(out.data, "latin1").toString("utf8")).toBe(text);
    });
  }

  it("a hidden file", async () => {
    const c = fx.stego[0];
    const cover = { width: c.w, height: c.h, data: new Uint8Array(Buffer.from(c.cover, "base64")) };
    const data = new Uint8Array([0, 1, 2, 250, 255]);
    const stego = await embed(cover, { kind: "file", name: "a b.bin", data }, "pw", "lsbm", { kdf: FAST });
    const path = join(dir, "file.rgb");
    writeFileSync(path, stego.data);
    const out = JSON.parse(execFileSync(PYTHON, ["-c", READ, String(c.h), String(c.w), path, "pw"]).toString());
    expect(out.kind).toBe(1);
    expect(out.name).toBe("a b.bin");
    expect(Array.from(Buffer.from(out.data, "latin1"))).toEqual(Array.from(data));
  });
});
