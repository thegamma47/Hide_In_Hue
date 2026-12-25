import { describe, expect, it } from "vitest";
import { argon2id } from "hash-wasm";
import {
  accountKeys,
  accountSalt,
  BOX_LEN,
  fromB64,
  messagePassphrase,
  newKeyPair,
  newSecret,
  NotForYouError,
  openSecret,
  sealSecret,
  toB64,
  unlockKey,
  WrongPasswordError,
} from "../src/keys";

// Small Argon2 settings: these tests check the key plumbing, not Argon2.
const master = async (email: string, password: string) =>
  argon2id({ password, salt: await accountSalt(email), iterations: 1, memorySize: 1024, parallelism: 1, hashLength: 32, outputType: "binary" });

describe("account keys", () => {
  it("gives a login key that is not the password and is stable", async () => {
    const a = await accountKeys(await master("Ann@Example.com", "correct horse"));
    const b = await accountKeys(await master("ann@example.com ", "correct horse"));
    expect(a.auth).toBe(b.auth);
    expect(a.auth).not.toContain("correct");
    expect(fromB64(a.auth)).toHaveLength(32);
    const other = await accountKeys(await master("ann@example.com", "correct horsf"));
    expect(other.auth).not.toBe(a.auth);
  });

  it("seals the private key so only the right password opens it", async () => {
    const acct = await accountKeys(await master("ann@example.com", "pw one two three"));
    const kp = await newKeyPair(acct.wrap);
    expect(fromB64(kp.publicKey)).toHaveLength(65);
    const key = await unlockKey(kp.keyBox, acct.wrap);
    expect(key.extractable).toBe(false);

    const wrong = await accountKeys(await master("ann@example.com", "pw one two four"));
    await expect(unlockKey(kp.keyBox, wrong.wrap)).rejects.toBeInstanceOf(WrongPasswordError);
  });
});

describe("message boxes", () => {
  it("only the recipient can open the secret", async () => {
    const ann = await accountKeys(await master("ann@example.com", "pw ann ann ann"));
    const bob = await accountKeys(await master("bob@example.com", "pw bob bob bob"));
    const a = await newKeyPair(ann.wrap);
    const b = await newKeyPair(bob.wrap);

    const secret = newSecret();
    const box = await sealSecret(secret, b.publicKey);
    expect(fromB64(box)).toHaveLength(BOX_LEN);
    expect(await openSecret(box, b.privateKey, b.publicKey)).toEqual(secret);
    await expect(openSecret(box, a.privateKey, a.publicKey)).rejects.toBeInstanceOf(NotForYouError);

    // Each seal uses a fresh one-time key, so the same secret never gives the same box.
    expect(await sealSecret(secret, b.publicKey)).not.toBe(box);

    // A changed byte is caught.
    const raw = fromB64(box);
    raw[90] ^= 1;
    await expect(openSecret(toB64(raw), b.privateKey, b.publicKey)).rejects.toBeInstanceOf(NotForYouError);
  });

  it("builds the engine passphrase from the secret and optional extra", () => {
    const s = new Uint8Array(32).fill(7);
    expect(messagePassphrase(s)).toBe(`hih-key:${toB64(s)}`);
    expect(messagePassphrase(s, "blue folder")).toBe(`hih-key:${toB64(s)}\nblue folder`);
  });
});

describe("base64url", () => {
  it("round-trips every length", () => {
    for (let n = 0; n < 40; n++) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      expect(fromB64(toB64(b))).toEqual(b);
      expect(toB64(b)).not.toMatch(/[+/=]/);
    }
  });
});
