/** Signing up, logging in and unlocking: the browser half of end-to-end keys. */
import { api, type User } from "./api";
import { engine } from "./engine/client";
import { accountKeys, accountSalt, newKeyPair, unlockKey, type Account } from "./keys";
import { saveKey } from "./keystore";

export type Session = { user: User; key: CryptoKey };

async function derive(email: string, password: string): Promise<Account> {
  return accountKeys(await engine.argon2(password, await accountSalt(email)));
}

async function remember(user: User, key: CryptoKey): Promise<Session> {
  await saveKey({ userId: user.id, publicKey: user.public_key!, privateKey: key });
  return { user, key };
}

/** Give an account made before end-to-end keys its keys. The plain password is sent this one last time. */
async function upgrade(password: string, account: Account): Promise<Session> {
  const kp = await newKeyPair(account.wrap);
  const user = await api.upgrade(password, account.auth, { public_key: kp.publicKey, key_box: kp.keyBox });
  return remember(user, kp.privateKey);
}

export async function signUp(email: string, name: string, password: string): Promise<Session> {
  const account = await derive(email, password);
  const kp = await newKeyPair(account.wrap);
  const user = await api.register(email, name, account.auth, { public_key: kp.publicKey, key_box: kp.keyBox });
  return remember(user, kp.privateKey);
}

export async function logIn(email: string, password: string): Promise<Session> {
  const [{ legacy }, account] = await Promise.all([api.prelogin(email), derive(email, password)]);
  if (legacy) {
    await api.login(email, password);
    return upgrade(password, account);
  }
  const user = await api.login(email, account.auth);
  return remember(user, await unlockKey(user.key_box!, account.wrap));
}

/** Logged in, but this device has no key (new device, cleared storage, or an older account). */
export async function unlock(user: User, password: string): Promise<Session> {
  const account = await derive(user.email, password);
  if (!user.key_box) return upgrade(password, account);
  return remember(user, await unlockKey(user.key_box, account.wrap));
}
