/**
 * Key derivation (Argon2id, WebAssembly) and AES-256-GCM (WebCrypto), matching
 * the Python engine's crypto.py. See that file for why there are two keys.
 */
import { argon2id } from "hash-wasm";

export const SALT_LEN = 16;
export const NONCE_LEN = 12;
export const KEY_LEN = 32;
export const TAG_LEN = 16;

const POSITION_SALT = new TextEncoder().encode("hideinhue/pos/v1");

export type KdfParams = { timeCost: number; memoryKib: number; parallelism: number };
export const DEFAULT_KDF: KdfParams = { timeCost: 3, memoryKib: 64 * 1024, parallelism: 1 };

export class DecryptionError extends Error {}

async function argon2(passphrase: string, salt: Uint8Array, kdf: KdfParams): Promise<Uint8Array> {
  if (!passphrase) throw new Error("Passphrase must not be empty.");
  return argon2id({
    password: new TextEncoder().encode(passphrase),
    salt,
    iterations: kdf.timeCost,
    memorySize: kdf.memoryKib,
    parallelism: kdf.parallelism,
    hashLength: KEY_LEN,
    outputType: "binary",
  });
}

export const derivePositionSeed = (passphrase: string, kdf: KdfParams = DEFAULT_KDF) =>
  argon2(passphrase, POSITION_SALT, kdf);

export const deriveEncryptionKey = (passphrase: string, salt: Uint8Array, kdf: KdfParams = DEFAULT_KDF) =>
  argon2(passphrase, salt, kdf);

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

const aesKey = (key: Uint8Array, use: KeyUsage) =>
  crypto.subtle.importKey("raw", key as BufferSource, "AES-GCM", false, [use]);

/** Returns [nonce, ciphertext with the 16-byte tag appended], the same layout as Python's AESGCM. */
export async function encrypt(plaintext: Uint8Array, key: Uint8Array, aad: Uint8Array): Promise<[Uint8Array, Uint8Array]> {
  const nonce = randomBytes(NONCE_LEN);
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce as BufferSource, additionalData: aad as BufferSource },
    await aesKey(key, "encrypt"),
    plaintext as BufferSource,
  );
  return [nonce, new Uint8Array(ct)];
}

export async function decrypt(ciphertext: Uint8Array, key: Uint8Array, nonce: Uint8Array, aad: Uint8Array): Promise<Uint8Array> {
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce as BufferSource, additionalData: aad as BufferSource },
      await aesKey(key, "decrypt"),
      ciphertext as BufferSource,
    );
    return new Uint8Array(pt);
  } catch {
    throw new DecryptionError("Authentication failed.");
  }
}

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
}
