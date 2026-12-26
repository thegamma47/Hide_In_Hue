import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { logIn, signUp } from "../account";
import { useAuth } from "../auth";
import { AuthLayout } from "../components/AuthLayout";

export function Login({ mode }: { mode: "login" | "signup" }) {
  const creating = mode === "signup";
  const { signedIn } = useAuth();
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
    <AuthLayout
      title={creating ? "Start your first story." : "Welcome back."}
      lede={
        creating
          ? "Your account gets its own key, made on this device. Messages to you open only here, with your password."
          : "Your messages are waiting, locked with a key only you hold."
      }
    >
      <form className="stack" onSubmit={submit}>
        <h2>{creating ? "Create an account" : "Log in"}</h2>
        {creating && (
          <label className="field">
            <span>Your name</span>
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </label>
        )}
        <label className="field">
          <span>Email</span>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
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
        <button className="button primary wide" disabled={busy}>
          {busy ? (creating ? "Making your keys…" : "Unlocking…") : creating ? "Create account" : "Log in"}
        </button>
        <p className="auth-switch">
          {creating ? (
            <>
              Already have an account? <Link to="/login">Log in</Link>
            </>
          ) : (
            <>
              New here? <Link to="/signup">Create an account</Link>
            </>
          )}
        </p>
        <p className="auth-switch">
          <Link to="/local">Try it without an account</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
