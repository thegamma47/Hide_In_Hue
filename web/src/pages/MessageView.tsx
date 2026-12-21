import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, formatDate, MODE_NAMES, type Message } from "../api";
import { useAuth } from "../auth";
import { PassphraseForm } from "../components/PassphraseForm";
import { Revealed } from "../components/Revealed";
import { engine, type Payload } from "../engine/client";

export function MessageView() {
  const { id = "" } = useParams();
  const { user } = useAuth();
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
          {formatDate(message.created_at)}. {MODE_NAMES[message.mode]} picture, {message.width} × {message.height}.
        </p>
        {payload ? (
          <Revealed payload={payload} />
        ) : (
          <PassphraseForm
            onSubmit={async (p, onStage) => {
              // Opened here, in the browser: the passphrase is never sent to the server.
              const { payload } = await engine.open(await api.image(message.id), p, message.mode, onStage);
              setPayload(payload);
              if (incoming && !message.opened_at) api.markOpened(message.id).catch(() => {});
            }}
          />
        )}
        <div className="actions">
          <a className="button" href={api.imageUrl(message.id)} download>Download picture</a>
          <button className="link danger" onClick={remove}>Delete message</button>
        </div>
      </div>
    </section>
  );
}
