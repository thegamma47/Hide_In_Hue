import { useEffect, useMemo, useState, type FormEvent } from "react";
import { formatBytes, MODE_NAMES, type Mode } from "../api";
import { engine, STAGE_TEXT, type Hidden, type Loaded, type Payload, type Stage } from "../engine/client";
import { CapacityMeter } from "./CapacityMeter";
import { ImageDrop } from "./ImageDrop";

const MODE_HELP: Record<Mode, string> = {
  lsbm: "Holds the most, and is quickest. Detection tools find it more easily. Keep the picture as the original file.",
  stealth: "Hides in the busy, textured parts of the picture, where detection tools struggle. Keep the picture as the original file.",
  qim: "Changes only brightness, as the first version of Hide In Hue did. Keep the picture as the original file.",
  robust: "Still opens after WhatsApp, Instagram or email lower the picture's quality. Holds less. Don't crop or resize it.",
};

/** The two everyday choices; "advanced" shows all four modes by name. */
type Choice = "secret" | "sharing";
const CHOICES: { id: Choice; title: string; help: string }[] = [
  {
    id: "secret",
    title: "Hard to detect",
    help: "Recommended. Hides where detection tools struggle to notice it. Send it as the original file, or through Hide In Hue.",
  },
  {
    id: "sharing",
    title: "Survives sharing",
    help: "Still opens after WhatsApp, Instagram or email lower the picture's quality. Holds less. Don't crop or resize it.",
  },
];

const encoder = new TextEncoder();

type Props = {
  title: string;
  submitLabel: string;
  /** Show a "To" field; its value is passed to lock and onHidden. */
  withRecipient?: boolean;
  /**
   * Lock with keys instead of a passphrase: returns what the engine hides with.
   * The passphrase fields then become an optional extra.
   */
  lock?: (to: string, extra: string) => Promise<string>;
  onHidden: (result: Hidden, mode: Mode, to: string, withPassphrase: boolean) => Promise<void>;
};

/** Choose a picture, write a message, pick a mode and passphrase; the browser does the hiding. */
export function HideForm({ title, submitLabel, withRecipient, lock, onHidden }: Props) {
  const [cover, setCover] = useState<File | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice>("secret");
  const [advanced, setAdvanced] = useState(false);
  const [picked, setPicked] = useState<Mode>("stealth");
  const [to, setTo] = useState("");
  const [useFile, setUseFile] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [extra, setExtra] = useState(!lock);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage | "lock" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!cover) return;
    let current = true;
    setLoaded(null);
    setLoadError(null);
    engine.load(cover).then(
      (l) => current && setLoaded(l),
      (e) => current && setLoadError(e.message),
    );
    return () => {
      current = false;
    };
  }, [cover]);

  const used = useMemo(() => {
    if (useFile) return file ? file.size + encoder.encode(file.name).length : 0;
    return encoder.encode(text).length;
  }, [useFile, file, text]);
  const cap = loaded?.capacity;
  // "Hard to detect" falls back to the standard mode when a long message or file doesn't fit.
  const mode: Mode = advanced ? picked : choice === "sharing" ? "robust" : cap && used > cap.stealth ? "lsbm" : "stealth";
  const fellBack = !advanced && choice === "secret" && mode === "lsbm";
  const room = cap?.[mode] ?? 0;
  const mismatch = pass2.length > 0 && pass !== pass2;
  const passOk = !extra || (pass.length >= 8 && pass === pass2);
  const ready = loaded && (!withRecipient || to) && used > 0 && used <= room && passOk;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    setStage(null);
    try {
      const payload: Payload =
        useFile && file
          ? { kind: "file", name: file.name.slice(-120), data: new Uint8Array(await file.arrayBuffer()) }
          : { kind: "text", text };
      setStage("lock");
      const secret = lock ? await lock(to, extra ? pass : "") : pass;
      const result = await engine.hide(payload, secret, mode, setStage);
      setStage("send");
      await onHidden(result, mode, to, extra);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="split" onSubmit={submit}>
      <div className="split-media">
        <ImageDrop file={cover} onFile={setCover} hint="Drop the picture your message will hide in" />
        {loaded && <CapacityMeter used={used} capacity={room} />}
        {loaded?.scaledFrom && (
          <p className="meter-text">
            Scaled down from {loaded.scaledFrom[0]} × {loaded.scaledFrom[1]} to {loaded.width} × {loaded.height}, so hiding
            stays quick. The finished picture will be this size.
          </p>
        )}
        {loadError && <p className="error on-dark" role="alert">{loadError}</p>}
      </div>

      <div className="split-form stack">
        <h1>{title}</h1>

        {withRecipient && (
          <label className="field">
            <span>To</span>
            <input type="email" placeholder="Their email" value={to} onChange={(e) => setTo(e.target.value)} required />
          </label>
        )}


        <div className="field">
          <div className="field-head">
            <span id="what-label">{useFile ? "File" : "Message"}</span>
            <button type="button" className="link" onClick={() => setUseFile(!useFile)}>
              {useFile ? "Write a message instead" : "Hide a file instead"}
            </button>
          </div>
          {useFile ? (
            <input type="file" aria-labelledby="what-label" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          ) : (
            <textarea aria-labelledby="what-label" rows={6} value={text} onChange={(e) => setText(e.target.value)} />
          )}
        </div>

        <fieldset className="field">
          <legend className="legend-row">
            <span>How to hide it</span>
            <button type="button" className="link" onClick={() => setAdvanced(!advanced)} aria-expanded={advanced}>
              {advanced ? "Fewer options" : "More options"}
            </button>
          </legend>
          <div className="choices">
            {advanced
              ? (["stealth", "lsbm", "robust", "qim"] as Mode[]).map((m) => (
                  <label key={m} className={`choice ${picked === m ? "chosen" : ""}`}>
                    <input type="radio" name="mode" value={m} checked={picked === m} onChange={() => setPicked(m)} />
                    <span className="choice-title">
                      {MODE_NAMES[m]}
                      {cap && <span className="choice-cap">{formatBytes(cap[m])}</span>}
                    </span>
                    <span className="choice-help">{MODE_HELP[m]}</span>
                  </label>
                ))
              : CHOICES.map((c) => (
                  <label key={c.id} className={`choice ${choice === c.id ? "chosen" : ""}`}>
                    <input type="radio" name="mode" value={c.id} checked={choice === c.id} onChange={() => setChoice(c.id)} />
                    <span className="choice-title">
                      {c.title}
                      {cap && (
                        <span className="choice-cap">{formatBytes(c.id === "sharing" ? cap.robust : cap.stealth)}</span>
                      )}
                    </span>
                    <span className="choice-help">{c.help}</span>
                  </label>
                ))}
          </div>
          {fellBack && (
            <p className="help">
              This is too long to hide the hard-to-detect way in this picture, so it will be hidden the standard way. It's
              just as locked, but detection tools could tell the picture holds something. Use a bigger picture to avoid this.
            </p>
          )}
        </fieldset>

        {lock && (
          <label className="check">
            <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} />
            <span>Also ask for a passphrase</span>
          </label>
        )}
        {lock && !extra && (
          <p className="help">
            Only the person you send it to can open this message: it's locked with their key, on this device. There's nothing
            to share with them.
          </p>
        )}
        {extra && (
        <>
        <div className="pair">
          <div className="field">
            <label htmlFor="pass">Passphrase</label>
            <input id="pass" type="password" autoComplete="new-password" minLength={8} value={pass} onChange={(e) => setPass(e.target.value)} required aria-describedby="pass-help" />
          </div>
          <div className="field">
            <label htmlFor="pass2">Repeat passphrase</label>
            <input id="pass2" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} required aria-invalid={mismatch} aria-describedby={mismatch ? "pass-mismatch" : undefined} />
          </div>
        </div>
        <p id="pass-help" className="help">
          {lock
            ? "At least 8 characters. They'll need it as well as their key, so tell it to them in person."
            : "At least 8 characters. Your message is locked and hidden on this device; the passphrase never leaves it. Share it in person or in another app."}
        </p>
        {mismatch && <p id="pass-mismatch" className="error">The passphrases don't match.</p>}
        </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary wide" disabled={!ready || busy}>
          {busy ? (stage === "send" ? "Sending…" : "Hiding…") : submitLabel}
        </button>
        {busy && stage && stage !== "send" && (
          <p className="quiet" aria-live="polite">{stage === "lock" ? "Locking it for them…" : STAGE_TEXT[stage]}</p>
        )}
        {!cover && <p className="quiet">Choose a picture first.</p>}
      </div>
    </form>
  );
}
