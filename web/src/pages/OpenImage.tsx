import { useState } from "react";
import { api, type Payload } from "../api";
import { ImageDrop } from "../components/ImageDrop";
import { PassphraseForm } from "../components/PassphraseForm";
import { Revealed } from "../components/Revealed";

/** Open a picture that arrived some other way, such as a chat app or email. */
export function OpenImage() {
  const [image, setImage] = useState<File | null>(null);
  const [payload, setPayload] = useState<Payload | null>(null);

  return (
    <section className="split">
      <div className="split-media">
        <ImageDrop
          file={image}
          onFile={(f) => {
            setImage(f);
            setPayload(null);
          }}
          hint="Drop a picture someone sent you outside the app"
        />
      </div>
      <div className="split-form stack">
        <h1>Open an image</h1>
        <p>Got a picture by email or a chat app? Add it here with the passphrase to read what's hidden inside.</p>
        {payload ? (
          <Revealed payload={payload} />
        ) : (
          <PassphraseForm disabled={!image} onSubmit={async (p) => setPayload(await api.extractUpload(image!, p))} />
        )}
      </div>
    </section>
  );
}
