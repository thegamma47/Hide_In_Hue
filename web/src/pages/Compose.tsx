import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, formatBytes, MODE_NAMES, type Capacity, type Message, type Mode } from "../api";
import { CapacityMeter } from "../components/CapacityMeter";
import { ImageDrop } from "../components/ImageDrop";

const MODE_HELP: Record<Mode, string> = {
  lsbm: "Holds the most. Send the picture as a file or PNG; compressing it as JPEG destroys the message.",
  stealth: "Hides changes in busy, textured parts of the picture, so detection tools struggle to find them. Also needs to stay a PNG.",
  qim: "Changes only brightness, as the original HideInHue did. Also needs to stay a PNG.",
  robust: "Holds less, but the message survives JPEG compression from chat apps. Don't crop or resize the picture.",
};

const encoder = new TextEncoder();

export function Compose() {
  const [cover, setCover] = useState<File | null>(null);
  const [capacity, setCapacity] = useState<Capacity | null>(null);
  const [capError, setCapError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("lsbm");
  const [to, setTo] = useState("");
  const [useFile, setUseFile] = useState(false);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Message | null>(null);

  useEffect(() => {
    if (!cover) return;
    setCapacity(null);
    setCapError(null);
    api.capacity(cover).then(setCapacity).catch((e) => setCapError(e.message));
  }, [cover]);

  const used = useMemo(() => {
    if (useFile) return file ? file.size + encoder.encode(file.name).length : 0;
    return encoder.encode(text).length;
  }, [useFile, file, text]);
  const room = capacity?.modes.find((m) => m.mode === mode)?.max_payload_bytes ?? 0;
  const mismatch = pass2.length > 0 && pass !== pass2;
  const ready = cover && capacity && to && used > 0 && used <= room && pass.length >= 8 && pass === pass2;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cover || !ready) return;
    const form = new FormData();
    form.append("cover", cover);
    form.append("recipient_email", to);
    form.append("passphrase", pass);
    form.append("mode", mode);
    if (useFile && file) form.append("file", file);
    else form.append("text", text);
    setBusy(true);
    setError(null);
    try {
      setSent(await api.send(form));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (sent) return <SentConfirmation message={sent} onAnother={() => location.assign("/new")} />;

  return (
    <form className="split" onSubmit={submit}>
      <div className="split-media">
        <ImageDrop file={cover} onFile={setCover} hint="Drop the picture your message will hide in" />
        {capacity && <CapacityMeter used={used} capacity={room} />}
        {capError && <p className="error on-dark" role="alert">{capError}</p>}
      </div>

      <div className="split-form stack">
        <h1>New message</h1>

        <label className="field">
          <span>To</span>
          <input type="email" placeholder="Their email" value={to} onChange={(e) => setTo(e.target.value)} required />
        </label>

        <fieldset className="field">
          <legend>How to hide it</legend>
          <div className="choices">
            {(["lsbm", "stealth", "qim", "robust"] as Mode[]).map((m) => {
              const cap = capacity?.modes.find((c) => c.mode === m);
              return (
                <label key={m} className={`choice ${mode === m ? "chosen" : ""}`}>
                  <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
                  <span className="choice-title">
                    {MODE_NAMES[m]}
                    {cap && <span className="choice-cap">{formatBytes(cap.max_payload_bytes)}</span>}
                  </span>
                  <span className="choice-help">{MODE_HELP[m]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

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
          At least 8 characters. Tell it to them in person or in another app; it isn't stored here.
        </p>
        {mismatch && <p id="pass-mismatch" className="error">The passphrases don't match.</p>}

        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary wide" disabled={!ready || busy}>
          {busy ? "Hiding…" : "Hide and send"}
        </button>
        {!cover && <p className="quiet">Choose a picture first.</p>}
      </div>
    </form>
  );
}

function SentConfirmation({ message, onAnother }: { message: Message; onAnother: () => void }) {
  return (
    <section className="split">
      <div className="split-media">
        <div className="viewer">
          <img src={api.imageUrl(message.id)} alt="The picture with your hidden message" />
        </div>
      </div>
      <div className="split-form stack">
        <h1>Sent to {message.recipient.display_name}</h1>
        <p>
          Your message is hidden in this picture. Picture quality after hiding: {message.psnr_db.toFixed(1)} dB
          {message.psnr_db >= 40 ? ", which looks identical to the original." : "; small changes may be visible up close."}
        </p>
        <p>
          {message.recipient.display_name} needs the passphrase to open it. Share it in person or in another app.
        </p>
        <div className="actions">
          <a className="button" href={api.imageUrl(message.id)} download>Download picture</a>
          <button className="button" onClick={onAnother}>Send another</button>
          <Link className="link" to="/sent">Go to sent</Link>
        </div>
      </div>
    </section>
  );
}
