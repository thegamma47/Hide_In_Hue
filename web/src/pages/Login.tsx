import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { logIn, signUp } from "../account";
import { useAuth } from "../auth";
import { Logo } from "../components/Logo";

export function Login() {
  const { signedIn } = useAuth();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signedIn(creating ? await signUp(email, name, password) : await logIn(email, password));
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
        <h1>Hide In Hue</h1>
        <p>Hide a private message inside a photo. Only the person you send it to can find it, and the photo looks the same as before.</p>
        <p>
          Messages are locked in your browser with keys only you and they hold, so not even this server can read them.{" "}
          <Link to="/local">Try it without an account</Link>.
        </p>
      </section>
      <form className="panel stack login-form" onSubmit={submit}>
        <h2>{creating ? "Create an account" : "Log in"}</h2>
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        {creating && (
          <label className="field">
            <span>Your name</span>
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </label>
        )}
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            aria-describedby={creating ? "password-help" : undefined}
            type="password"
            autoComplete={creating ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={creating ? 10 : undefined}
            required
          />
          {creating && (
            <small id="password-help">
              At least 10 characters. It also protects your messages, so it can't be reset: if you forget it, old messages
              can't be opened.
            </small>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>
          {busy ? (creating ? "Making your keys…" : "Unlocking…") : creating ? "Create account" : "Log in"}
        </button>
        <button type="button" className="link" onClick={() => setCreating(!creating)}>
          {creating ? "I already have an account" : "Create an account"}
        </button>
      </form>
    </div>
  );
}
