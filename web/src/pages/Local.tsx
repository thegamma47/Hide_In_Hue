import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router-dom";
import { download } from "../api";
import { HideForm } from "../components/HideForm";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";
import type { Hidden } from "../engine/client";
import { OpenImage } from "./OpenImage";

/** Hide and open pictures without an account. Nothing is uploaded: the server only serves this page. */
export function Local({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Hide In Hue">
          <Logo />
          <span>Hide In Hue</span>
        </Link>
        <nav aria-label="Without an account">
          <NavLink to="/local" end>Hide a message</NavLink>
          <NavLink to="/local/open">Open a picture</NavLink>
        </nav>
        <div className="topbar-end">
          <ThemeToggle />
          <Link to={signedIn ? "/" : "/login"} className="link">{signedIn ? "Back to inbox" : "Log in"}</Link>
        </div>
      </header>
      <p className="notice">
        Everything on this page happens on your device. The picture, your message and the passphrase are never uploaded.
      </p>
      <main>
        <Routes>
          <Route index element={<LocalHide />} />
          <Route path="open" element={<OpenImage />} />
        </Routes>
      </main>
    </div>
  );
}

function LocalHide() {
  const [done, setDone] = useState<Hidden | null>(null);
  if (done) return <Done result={done} />;
  return <HideForm title="Hide a message" submitLabel="Hide" onHidden={async (r) => setDone(r)} />;
}

function Done({ result }: { result: Hidden }) {
  const [url, setUrl] = useState<string>("");
  useEffect(() => {
    const u = URL.createObjectURL(result.png);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [result.png]);

  return (
    <section className="split">
      <div className="split-media">
        <div className="viewer">{url && <img src={url} alt="The picture with your hidden message" />}</div>
      </div>
      <div className="split-form stack">
        <h1>Your message is hidden</h1>
        <p>
          Picture quality after hiding: {Math.min(result.psnr, 99).toFixed(1)} dB
          {result.psnr >= 40 ? ", which looks identical to the original." : "; small changes may be visible up close."}
        </p>
        <p>Save the picture and send it as a file. Whoever receives it opens it on this page with the passphrase.</p>
        <div className="actions">
          <button className="button primary" onClick={() => download(result.png, "hidden.png")}>Save picture</button>
          <button className="button" onClick={() => location.assign("/local")}>Hide another</button>
        </div>
      </div>
    </section>
  );
}
