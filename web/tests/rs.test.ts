import { describe, expect, it } from "vitest";
import { ReedSolomonError, rsDecode, rsEncode } from "../src/engine/rs";
import fx from "./fixtures.json";

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));

describe("Reed-Solomon", () => {
  it("encodes exactly like reedsolo", () => {
    for (const c of fx.rs) expect(Buffer.from(rsEncode(bytes(c.data), c.nsym)).toString("base64")).toBe(c.encoded);
  });

  it("corrects up to nsym/2 errors per block", () => {
    for (const c of fx.rs.filter((c) => c.nsym > 0)) {
      const enc = bytes(c.encoded);
      for (let b = 0; b < enc.length; b += 255) {
        const end = Math.min(enc.length, b + 255);
        for (let k = 0; k < c.nsym / 2; k++) enc[b + ((k * 37) % (end - b))] ^= 0x5a + k;
      }
      expect(rsDecode(enc, c.nsym)).toEqual(bytes(c.data));
    }
  });

  it("refuses blocks with too many errors", () => {
    const c = fx.rs[0]; // nsym 16, one block
    const enc = bytes(c.encoded);
    for (let k = 0; k < 12; k++) enc[k * 4] ^= 0xff;
    expect(() => rsDecode(enc, c.nsym)).toThrow(ReedSolomonError);
  });
});
