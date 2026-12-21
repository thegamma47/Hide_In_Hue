import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { Generator, Pcg64, seedSequenceState } from "../src/engine/random";
import fx from "./fixtures.json";

const hex64 = (hi: number, lo: number) => hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");

describe("NumPy-compatible randomness", () => {
  it("SeedSequence matches", () => {
    for (const c of fx.seed_sequence) {
      const w = seedSequenceState(BigInt(c.seed));
      const got = [0, 1, 2, 3].map((k) => hex64(w[2 * k + 1], w[2 * k]));
      expect(got).toEqual(c.state);
    }
  });

  it("PCG64 stream matches", () => {
    for (const c of fx.pcg64) {
      const g = new Pcg64(BigInt(c.seed));
      const got = c.u64.map(() => (g.next64(), hex64(g.hi, g.lo)));
      expect(got).toEqual(c.u64);
    }
  });

  it("integers() matches", () => {
    for (const c of fx.integers) expect(new Generator(BigInt(c.seed)).integers(c.high, c.values.length)).toEqual(c.values);
  });

  it("shuffle() matches", () => {
    for (const c of fx.shuffle) {
      const a = new Uint32Array(c.n).map((_, i) => i);
      new Generator(BigInt(c.seed)).shuffle(a);
      expect(Array.from(a.slice(0, 20))).toEqual(c.head);
      expect(createHash("sha256").update(new Uint8Array(a.buffer)).digest("hex")).toBe(c.sha256);
    }
  });
});
