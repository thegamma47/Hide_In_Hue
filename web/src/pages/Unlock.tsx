import { useState, type FormEvent } from "react";
import { unlock } from "../account";
import { useAuth } from "../auth";
import { AuthLayout } from "../components/AuthLayout";

/** Logged in, but this device doesn't hold the private key yet. */
export function Unlock() {
  const { user, signedIn, signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signedIn(await unlock(user, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={`Welcome back, ${user.display_name}.`}
      lede={
        user.key_box
          ? "Your messages are locked with your own key. Enter your password to unlock them on this device."
          : "Messages are now locked with keys only you and the people you write to hold. Enter your password once to set up yours."
      }
    >
      <form className="stack" onSubmit={submit}>
        <h2>{user.key_box ? "Unlock" : "Set up your keys"}</h2>
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary wide" disabled={busy || !password}>
          {busy ? "Unlocking…" : user.key_box ? "Unlock" : "Set up"}
        </button>
        <button type="button" className="link" onClick={signOut} style={{ justifySelf: "start" }}>
          Log out
        </button>
      </form>
    </AuthLayout>
  );
}
