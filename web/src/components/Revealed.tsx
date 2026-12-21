import { downloadBase64, formatBytes, type Payload } from "../api";

/** The hidden content, shown as a letter once the passphrase opens it. */
export function Revealed({ payload }: { payload: Payload }) {
  if (payload.kind === "text") {
    return (
      <article className="letter" aria-live="polite">
        {payload.text}
      </article>
    );
  }
  return (
    <div className="letter file" aria-live="polite">
      <p>
        A file was hidden in this picture: <strong>{payload.filename}</strong> ({formatBytes(payload.size_bytes)}).
      </p>
      <button className="button primary" onClick={() => downloadBase64(payload.data_base64!, payload.filename ?? "file")}>
        Save {payload.filename}
      </button>
    </div>
  );
}
