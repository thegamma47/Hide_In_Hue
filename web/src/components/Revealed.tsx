import { download, formatBytes } from "../api";
import type { Payload } from "../engine/client";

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
        A file was hidden in this picture: <strong>{payload.name}</strong> ({formatBytes(payload.data.length)}).
      </p>
      <button className="button primary" onClick={() => download(payload.data, payload.name || "file")}>
        Save {payload.name}
      </button>
    </div>
  );
}
