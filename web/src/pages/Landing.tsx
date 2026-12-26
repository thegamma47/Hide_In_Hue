import { Link } from "react-router-dom";
import { Logo } from "../components/Logo";
import { Reveal } from "../components/Reveal";
import { ThemeToggle } from "../components/ThemeToggle";
import "./landing.css";

const CARDS = [
  { src: "/landing/contours.webp", cls: "c1" },
  { src: "/landing/coffee.webp", cls: "c2" },
  { src: "/landing/rocket.webp", cls: "c3" },
  { src: "/landing/chelsea.webp", cls: "c4" },
  { src: "/landing/hubble.webp", cls: "c5" },
  { src: "/landing/colour.webp", cls: "c6" },
];

const STEPS = [
  { title: "Choose a photo", text: "Any picture you already have. It doesn't leave your device until the message is locked inside it." },
  { title: "Write to someone", text: "Type a message or attach a file, and pick who it's for. There's no passphrase to make up or pass on." },
  { title: "Only they can open it", text: "It arrives in their inbox looking like an ordinary photo. One click on their device reveals what it carries." },
];

const FACTS = [
  {
    term: "Locked before it leaves",
    text: "Your browser encrypts the message with AES-256-GCM and hides it in the photo. The server only ever receives the finished picture.",
  },
  {
    term: "Keys only the two of you hold",
    text: "Each account has its own key pair, made on your device and sealed with your password. Not even our server can open your messages.",
  },
  {
    term: "Hard to detect",
    text: "Changes go into the busy, textured parts of a photo, where detection tools struggle. To the eye, nothing moves.",
  },
  {
    term: "Survives sharing, if you need it",
    text: "Choose the robust way and the message still opens after a chat app recompresses the picture.",
  },
];

export function Landing() {
  return (
    <div className="landing">
      <header className="site-head">
        <Link to="/" className="brand" aria-label="Hide In Hue, home">
          <Logo />
          <span>Hide In Hue</span>
        </Link>
        <nav aria-label="Sections">
          <a href="#reveal">See it</a>
          <a href="#how">How it works</a>
          <a href="#privacy">Privacy</a>
        </nav>
        <div className="site-head-end">
          <ThemeToggle />
          <Link to="/login" className="link">Log in</Link>
          <Link to="/signup" className="button primary">Get started</Link>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-cards" aria-hidden="true">
            {CARDS.map((c) => (
              <img key={c.cls} src={c.src} alt="" className={`card ${c.cls}`} />
            ))}
          </div>
          <div className="hero-copy">
            <h1>
              Your image.
              <br />
              Another story.
            </h1>
            <p>
              Hide a private message inside an ordinary photo. It looks exactly the same, and only the person you send it
              to can read what it carries.
            </p>
            <div className="actions">
              <Link to="/signup" className="button primary">Get started</Link>
              <Link to="/local" className="link">Try it without an account</Link>
            </div>
          </div>
        </section>

        <section className="reveal-band" id="reveal">
          <div className="reveal-copy">
            <h2>This espresso is carrying a letter.</h2>
            <p>
              We hid a note in it, 66,000 characters long. Drag across the photo to see every pixel that changed: amber went
              up one shade, blue went down one. Uncover enough and you'll find the note. On top, nothing looks different,
              because no pixel moved by more than one shade in 256.
            </p>
            <dl className="reveal-figures">
              <div>
                <dt>42%</dt>
                <dd>of pixels changed</dd>
              </div>
              <div>
                <dt>55.9 dB</dt>
                <dd>picture quality, which looks identical</dd>
              </div>
            </dl>
          </div>
          <Reveal
            photo="/landing/reveal-photo.webp"
            hidden="/landing/reveal-hidden.webp"
            alt="A photo of an espresso. Dragging across it uncovers a map of the pixels that changed to hide a message."
            message={
              <>
                <p className="reveal-letter-label">Found in the photo</p>
                <p className="reveal-letter-text">
                  Meet me at the north gate at six. Bring the blue folder and tell no one.
                </p>
                <p className="reveal-letter-note">
                  The same note, repeated to fill 66,000 characters. Only the right key turns those pixels back into words.
                </p>
              </>
            }
          />
        </section>

        <section className="how" id="how">
          <h2>Three steps, nothing to share.</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="how-n" aria-hidden="true">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="privacy" id="privacy">
          <div className="privacy-head">
            <h2>Private by design, not by promise.</h2>
            <p>
              Everything that matters happens on your device. The details are in the{" "}
              <a href="https://github.com/thegamma47/Hide_In_Hue/blob/main/docs/report.md">project report</a>.
            </p>
          </div>
          <dl className="facts">
            {FACTS.map((f) => (
              <div key={f.term}>
                <dt>{f.term}</dt>
                <dd>{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="closing">
          <h2>Start a new story.</h2>
          <div className="actions">
            <Link to="/signup" className="button primary">Create an account</Link>
            <Link to="/local" className="link">Or try it without one</Link>
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <span className="brand small">
          <Logo size={22} />
          <span>Hide In Hue</span>
        </span>
        <p>A research project in image steganography. Photos: CC0 and public domain.</p>
      </footer>
    </div>
  );
}
