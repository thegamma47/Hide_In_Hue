import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

/** Dark stage with photos on the left, the form on paper on the right. */
export function AuthLayout({ title, lede, children }: { title: ReactNode; lede: ReactNode; children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-stage">
        <div className="auth-cards" aria-hidden="true">
          <img src="/landing/coffee.webp" alt="" />
          <img src="/landing/contours.webp" alt="" />
          <img src="/landing/rocket.webp" alt="" />
        </div>
        <Link to="/" className="brand" aria-label="Hide In Hue, home">
          <Logo />
          <span>Hide In Hue</span>
        </Link>
        <div className="stack">
          <h1>{title}</h1>
          <p>{lede}</p>
        </div>
      </section>
      <section className="auth-form">
        <div style={{ justifySelf: "end" }}>
          <ThemeToggle />
        </div>
        {children}
      </section>
    </div>
  );
}
