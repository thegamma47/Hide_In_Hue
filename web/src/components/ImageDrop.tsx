import { useEffect, useRef, useState, type DragEvent } from "react";

type Props = { file: File | null; onFile: (f: File) => void; hint: string };

/** The dark viewing area where a photo is dropped and shown. */
export function ImageDrop({ file, onFile, hint }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files[0];
    if (f) onFile(f);
  };

  return (
    <div
      className={`viewer drop ${over ? "over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
    >
      {url ? (
        <img src={url} alt="Chosen picture" />
      ) : (
        <p className="viewer-empty">{hint}</p>
      )}
      <button type="button" className="button on-dark" onClick={() => input.current?.click()}>
        {file ? "Choose another picture" : "Choose a picture"}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/bmp,image/tiff,image/webp"
        hidden
        onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
      />
    </div>
  );
}
