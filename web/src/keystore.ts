/**
 * Keeps the unlocked private key on this device between page loads, so people
 * don't type their password on every visit. The key is a non-extractable
 * CryptoKey: IndexedDB can store it, but no script can read its bytes. Logging
 * out deletes it.
 */
const DB = "hideinhue";
const STORE = "keys";

export type StoredKey = { userId: string; publicKey: string; privateKey: CryptoKey };

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "userId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function loadKey(userId: string, publicKey: string): Promise<CryptoKey | null> {
  try {
    const k = await run<StoredKey | undefined>("readonly", (s) => s.get(userId));
    return k && k.publicKey === publicKey ? k.privateKey : null;
  } catch {
    return null; // private browsing or storage turned off: ask for the password instead
  }
}

export async function saveKey(k: StoredKey): Promise<void> {
  try {
    await run("readwrite", (s) => s.put(k));
  } catch {
    /* kept in memory for this visit only */
  }
}

export async function clearKeys(): Promise<void> {
  try {
    await run("readwrite", (s) => s.clear());
  } catch {
    /* nothing stored */
  }
}
