import { useState, type FormEvent } from "react";
import { unlock } from "../account";
import { useAuth } from "../auth";
import { Logo } from "../components/Logo";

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
    <div className="login">
      <section className="login-intro">
        <Logo size={44} />
        <h1>Welcome back, {user.display_name}</h1>
        <p>
          {user.key_box
            ? "Your messages are locked with your own key. Enter your password to unlock them on this device."
            : "Messages are now locked with keys only you and the people you write to hold. Enter your password once to set up yours."}
        </p>
      </section>
      <form className="panel stack login-form" onSubmit={submit}>
        <h2>{user.key_box ? "Unlock" : "Set up your keys"}</h2>
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy || !password}>
          {busy ? "Unlocking…" : user.key_box ? "Unlock" : "Set up"}
        </button>
        <button type="button" className="link" onClick={signOut}>
          Log out
        </button>
      </form>
    </div>
  );
}
