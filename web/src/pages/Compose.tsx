import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type Message } from "../api";
import { HideForm } from "../components/HideForm";

export function Compose() {
  const [sent, setSent] = useState<Message | null>(null);
  if (sent) return <SentConfirmation message={sent} />;
  return (
    <HideForm
      title="New message"
      submitLabel="Hide and send"
      withRecipient
      onHidden={async (r, mode, to) => setSent(await api.upload(r.png, to, mode, r.psnr, r.ssim))}
    />
  );
}

function SentConfirmation({ message }: { message: Message }) {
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
          <button className="button" onClick={() => location.assign("/new")}>Send another</button>
          <Link className="link" to="/sent">Go to sent</Link>
        </div>
      </div>
    </section>
  );
}
