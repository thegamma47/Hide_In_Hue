/**
 * End-to-end keys. Everything here runs in the browser; the server only ever
 * sees public keys and data encrypted under keys it does not have.
 *
 * Account: Argon2id(password, salt from the email) gives a master secret. From it,
 * HKDF makes two independent keys: "auth", which is sent to the server in place of
 * the password, and "wrap", which encrypts the user's private key and never leaves
 * the browser. Knowing "auth" (or its hash) does not reveal "wrap".
 *
 * Messages: each picture is hidden with a fresh random 256-bit secret. That secret
 * is sealed (ECDH P-256 with a one-time key, HKDF-SHA256, AES-256-GCM) to the
 * recipient's public key and to the sender's, and the two sealed boxes travel with
 * the message. An optional passphrase can be added on top of the secret.
 */

const enc = new TextEncoder();
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
const ACCOUNT_SALT = "hideinhue/account/v1";
const KEYBOX_AAD = enc.encode("hideinhue/keybox/v1");
const WRAP_INFO = enc.encode("hideinhue/wrap/v1");
const PUBLIC_LEN = 65;
const IV_LEN = 12;
export const BOX_LEN = PUBLIC_LEN + IV_LEN + 32 + 16;

export class WrongPasswordError extends Error {
  constructor() {
    super("Wrong password.");
  }
}

export function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64(text: string): Uint8Array {
  const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

const buf = (b: Uint8Array) => b as BufferSource;
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) out.set(p, (o += p.length) - p.length);
  return out;
};

async function hkdfBits(ikm: Uint8Array, salt: Uint8Array, info: string | Uint8Array): Promise<Uint8Array> {
  const base = await crypto.subtle.importKey("raw", buf(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: buf(salt), info: buf(typeof info === "string" ? enc.encode(info) : info) },
    base,
    256,
  );
  return new Uint8Array(bits);
}

const aes = (raw: Uint8Array, uses: KeyUsage[]) => crypto.subtle.importKey("raw", buf(raw), "AES-GCM", false, uses);

export async function accountSalt(email: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(`${ACCOUNT_SALT}\0${email.trim().toLowerCase()}`));
  return new Uint8Array(digest).slice(0, 16);
}

export type Account = { auth: string; wrap: CryptoKey };

/** Split the Argon2id output of the password into the login key and the key-wrapping key. */
export async function accountKeys(master: Uint8Array): Promise<Account> {
  const none = new Uint8Array(0);
  const auth = await hkdfBits(master, none, "hideinhue/account/auth");
  const wrap = await hkdfBits(master, none, "hideinhue/account/wrap");
  return { auth: toB64(auth), wrap: await aes(wrap, ["encrypt", "decrypt"]) };
}

export type KeyPair = { publicKey: string; keyBox: string; privateKey: CryptoKey };

/** A new key pair, with the private key sealed under the account's wrap key. */
export async function newKeyPair(wrap: CryptoKey): Promise<KeyPair> {
  const pair = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: buf(KEYBOX_AAD) }, wrap, buf(pkcs8)));
  return { publicKey: toB64(pub), keyBox: toB64(cat(iv, ct)), privateKey: await importPrivate(pkcs8) };
}

async function unseal(box: Uint8Array, wrap: CryptoKey): Promise<Uint8Array> {
  try {
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: buf(box.slice(0, IV_LEN)), additionalData: buf(KEYBOX_AAD) },
      wrap,
      buf(box.slice(IV_LEN)),
    );
    return new Uint8Array(pt);
  } catch {
    throw new WrongPasswordError();
  }
}

/** Imported as non-extractable: page scripts can use it but can never read it out. */
async function importPrivate(pkcs8: Uint8Array): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey("pkcs8", buf(pkcs8), ECDH, false, ["deriveBits"]);
  } finally {
    pkcs8.fill(0);
  }
}

/** Open the stored private key with the account's wrap key. */
export async function unlockKey(keyBox: string, wrap: CryptoKey): Promise<CryptoKey> {
  return importPrivate(await unseal(fromB64(keyBox), wrap));
}

async function boxKey(shared: Uint8Array, ephemeral: Uint8Array, recipient: Uint8Array): Promise<CryptoKey> {
  return aes(await hkdfBits(shared, cat(ephemeral, recipient), WRAP_INFO), ["encrypt", "decrypt"]);
}

/** Seal a message secret so only the holder of `publicKey`'s private key can open it. */
export async function sealSecret(secret: Uint8Array, publicKey: string): Promise<string> {
  const recipient = fromB64(publicKey);
  const them = await crypto.subtle.importKey("raw", buf(recipient), ECDH, false, []);
  const eph = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: them }, eph.privateKey, 256));
  const key = await boxKey(shared, ephPub, recipient);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: buf(WRAP_INFO) }, key, buf(secret)));
  return toB64(cat(ephPub, iv, ct));
}

export class NotForYouError extends Error {
  constructor() {
    super("This message could not be unlocked with your key.");
  }
}

/** Open a sealed box with our private key. `ownPublicKey` is part of the key derivation. */
export async function openSecret(box: string, privateKey: CryptoKey, ownPublicKey: string): Promise<Uint8Array> {
  const raw = fromB64(box);
  if (raw.length !== BOX_LEN) throw new NotForYouError();
  const ephPub = raw.slice(0, PUBLIC_LEN);
  try {
    const eph = await crypto.subtle.importKey("raw", buf(ephPub), ECDH, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: eph }, privateKey, 256));
    const key = await boxKey(shared, ephPub, fromB64(ownPublicKey));
    const iv = raw.slice(PUBLIC_LEN, PUBLIC_LEN + IV_LEN);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: buf(WRAP_INFO) }, key, buf(raw.slice(PUBLIC_LEN + IV_LEN)));
    return new Uint8Array(pt);
  } catch {
    throw new NotForYouError();
  }
}

export const newSecret = () => crypto.getRandomValues(new Uint8Array(32));

/** What the engine hides with: the random secret, plus the optional passphrase. */
export function messagePassphrase(secret: Uint8Array, extra?: string): string {
  return `hih-key:${toB64(secret)}${extra ? `\n${extra}` : ""}`;
}
