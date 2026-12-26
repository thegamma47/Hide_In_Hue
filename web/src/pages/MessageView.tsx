import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, formatDate, MODE_NAMES, type Message } from "../api";
import { useAuth } from "../auth";
import { PassphraseForm } from "../components/PassphraseForm";
import { Revealed } from "../components/Revealed";
import { engine, STAGE_TEXT, type Payload, type Stage } from "../engine/client";
import { messagePassphrase, openSecret } from "../keys";
import { useNotify } from "../notify";

export function MessageView() {
  const { id = "" } = useParams();
  const { user, key } = useAuth();
  const { refresh } = useNotify();
  const navigate = useNavigate();
  const [message, setMessage] = useState<Message | null>(null);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.message(id).then(setMessage).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <section className="page narrow"><p className="error" role="alert">{error}</p></section>;
  if (!message) return <section className="page narrow"><p className="quiet">Loading…</p></section>;

  const incoming = message.recipient.email === user?.email;
  const box = incoming ? message.recipient_box : message.sender_box;

  // Opened here, in the browser: no key or passphrase is ever sent to the server.
  const open = async (extra: string | null, onStage: (s: Stage) => void) => {
    const secret = box ? messagePassphrase(await openSecret(box, key!, user!.public_key!), extra ?? "") : extra!;
    const { payload } = await engine.open(await api.image(message.id), secret, message.mode, onStage);
    setPayload(payload);
    if (incoming && !message.opened_at) api.markOpened(message.id).then(refresh, () => {});
  };
  const remove = async () => {
    if (!confirm("Delete this message for both of you? This can't be undone.")) return;
    await api.remove(message.id);
    navigate(incoming ? "/" : "/sent");
  };

  return (
    <section className="split">
      <div className="split-media">
        <div className="viewer">
          <img src={api.imageUrl(message.id)} alt={`Picture from ${message.sender.display_name}`} />
        </div>
      </div>
      <div className="split-form stack">
        <h1>{incoming ? `From ${message.sender.display_name}` : `To ${message.recipient.display_name}`}</h1>
        <p className="quiet">
          {formatDate(message.created_at)}. Hidden the {MODE_NAMES[message.mode].toLowerCase()} way, {message.width} × {message.height}.
        </p>
        {payload ? (
          <Revealed payload={payload} />
        ) : box && !message.has_passphrase ? (
          <OpenButton onOpen={(onStage) => open(null, onStage)} />
        ) : (
          <>
            {box && <p>{incoming ? message.sender.display_name : "You"} added a passphrase as well. Ask for it in person.</p>}
            <PassphraseForm onSubmit={(p, onStage) => open(p, onStage)} />
          </>
        )}
        <div className="actions">
          <a className="button" href={api.imageUrl(message.id)} download>Download picture</a>
          <button className="link danger" onClick={remove}>Delete message</button>
        </div>
      </div>
    </section>
  );
}

function OpenButton({ onOpen }: { onOpen: (onStage: (s: Stage) => void) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await onOpen(setStage);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <p>Locked with your key. Nothing to type.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button primary" onClick={go} disabled={busy}>
        {busy ? "Opening…" : "Open message"}
      </button>
      {busy && <p className="quiet" aria-live="polite">{stage ? STAGE_TEXT[stage] : "Unlocking…"}</p>}
    </div>
  );
}
