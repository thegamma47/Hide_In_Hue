import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Boxes, type Message } from "../api";
import { useAuth } from "../auth";
import { HideForm } from "../components/HideForm";
import { messagePassphrase, newSecret, sealSecret } from "../keys";

export function Compose() {
  const { user } = useAuth();
  const [sent, setSent] = useState<Message | null>(null);
  const boxes = useRef<Boxes | null>(null);
  if (sent) return <SentConfirmation message={sent} />;
  return (
    <HideForm
      title="New message"
      submitLabel="Hide and send"
      withRecipient
      lock={async (to, extra) => {
        // A fresh secret for this picture, sealed to their key and to ours (for Sent).
        const them = await api.publicKey(to);
        const secret = newSecret();
        boxes.current = {
          recipient_box: await sealSecret(secret, them.public_key),
          sender_box: await sealSecret(secret, user!.public_key!),
        };
        return messagePassphrase(secret, extra);
      }}
      onHidden={async (r, mode, to, withPassphrase) =>
        setSent(await api.upload(r.png, to, mode, r.psnr, r.ssim, boxes.current, withPassphrase))
      }
    />
  );
}

function SentConfirmation({ message }: { message: Message }) {
  const name = message.recipient.display_name;
  return (
    <section className="split">
      <div className="split-media">
        <div className="viewer">
          <img src={api.imageUrl(message.id)} alt="The picture with your hidden message" />
        </div>
      </div>
      <div className="split-form stack">
        <h1>Sent to {name}</h1>
        <p>
          Your message is hidden in this picture. Picture quality after hiding: {message.psnr_db.toFixed(1)} dB
          {message.psnr_db >= 40 ? ", which looks identical to the original." : "; small changes may be visible up close."}
        </p>
        <p>
          {message.has_passphrase
            ? `Only ${name} can open it, and they'll also need the passphrase you chose.`
            : `Only ${name} can open it. There's nothing to share: it opens with their key.`}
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
