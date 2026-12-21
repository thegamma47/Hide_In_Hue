import { useState, type FormEvent } from "react";

type Props = { onSubmit: (passphrase: string) => Promise<void>; disabled?: boolean; label?: string };

export function PassphraseForm({ onSubmit, disabled, label = "Open message" }: Props) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit(value);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        <span>Passphrase</span>
        <input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
        />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy || disabled || !value}>
        {busy ? "Opening…" : label}
      </button>
    </form>
  );
}
