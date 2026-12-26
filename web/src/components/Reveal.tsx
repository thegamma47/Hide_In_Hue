import { useEffect, useRef, useState, type ReactNode } from "react";

type Props = {
  photo: string;
  hidden: string;
  alt: string;
  /** The hidden message, one string per line, drawn out of the pixels once found. */
  lines: string[];
  /** A short note shown under the photo once the message is found. */
  note: ReactNode;
};

/** Share of the photo that has to be wiped away before the message shows. */
const FOUND_AT = 0.6;

/**
 * Drag across the photo to wipe it away and show what it carries underneath.
 * The photo is drawn on a canvas; strokes erase it, uncovering the image below.
 * The first time it scrolls into view it draws one stroke by itself, to show the idea.
 * Once most of it is uncovered, the message condenses out of the pixels themselves:
 * the noise fades back and the letters are made of the same changed pixels, at full strength.
 */
export function Reveal({ photo, hidden, alt, lines, note }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [touched, setTouched] = useState(false);
  const [uncovered, setUncovered] = useState(0);
  const [found, setFound] = useState(false);
  const lastMeasure = useRef(0);

  /** How much of the photo is wiped away, from a sparse sample of the canvas. */
  const measure = (force = false) => {
    const now = performance.now();
    if (!force && now - lastMeasure.current < 120) return;
    lastMeasure.current = now;
    const c = canvas.current;
    if (!c) return;
    const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let clear = 0;
    let n = 0;
    for (let i = 3; i < px.length; i += 4 * 7) {
      n++;
      if (px[i] < 128) clear++;
    }
    const share = clear / n;
    setUncovered(share);
    if (share >= FOUND_AT) setFound(true);
  };
  const last = useRef<[number, number] | null>(null);
  const img = useRef<HTMLImageElement | null>(null);

  const cover = () => {
    const c = canvas.current;
    if (!c || !img.current) return;
    const ctx = c.getContext("2d")!;
    ctx.globalCompositeOperation = "source-over";
    ctx.drawImage(img.current, 0, 0, c.width, c.height);
  };

  const brush = (x: number, y: number) => {
    const c = canvas.current!;
    const ctx = c.getContext("2d")!;
    const r = c.width * 0.07;
    ctx.globalCompositeOperation = "destination-out";
    const from = last.current ?? [x, y];
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from[0], y - from[1]) / (r / 4)));
    for (let i = 1; i <= steps; i++) {
      const px = from[0] + ((x - from[0]) * i) / steps;
      const py = from[1] + ((y - from[1]) * i) / steps;
      const g = ctx.createRadialGradient(px, py, r * 0.35, px, py, r);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    last.current = [x, y];
  };

  useEffect(() => {
    const i = new Image();
    i.src = photo;
    i.onload = () => {
      const c = canvas.current;
      if (!c) return;
      c.width = i.naturalWidth;
      c.height = i.naturalHeight;
      img.current = i;
      cover();
      setReady(true);
    };
  }, [photo]);

  // One demonstration stroke, the first time it comes into view.
  useEffect(() => {
    if (!ready || !canvas.current) return;
    const c = canvas.current;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const path = (t: number): [number, number] => [c.width * (0.12 + 0.76 * t), c.height * (0.62 - 0.28 * Math.sin(t * Math.PI * 1.3))];
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        if (reduce) {
          for (let t = 0; t <= 1; t += 0.02) brush(...path(t));
          last.current = null;
          return;
        }
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / 1400);
          brush(...path(t));
          if (t < 1) requestAnimationFrame(step);
          else last.current = null;
        };
        requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    io.observe(c);
    return () => io.disconnect();
  }, [ready]);

  // Draw the words out of the changed-pixel map, at twice its size so each pixel reads as a grain.
  useEffect(() => {
    if (!found || !words.current) return;
    const c = words.current;
    let live = true;
    const map = new Image();
    map.src = hidden;
    Promise.all([map.decode(), document.fonts.load('400 100px "Newsreader Variable"').catch(() => [])]).then(() => {
      if (!live) return;
      const W = map.naturalWidth * 2;
      const H = map.naturalHeight * 2;
      c.width = W;
      c.height = H;
      const layer = () => {
        const l = document.createElement("canvas");
        l.width = W;
        l.height = H;
        const lx = l.getContext("2d")!;
        lx.imageSmoothingEnabled = false;
        return [l, lx] as const;
      };
      const size = Math.round(W * 0.062);
      const lh = size * 1.12;
      const top = H / 2 - (lh * (lines.length - 1)) / 2;
      const write = (ctx: CanvasRenderingContext2D) => {
        ctx.font = `400 ${size}px "Newsreader Variable", Georgia, serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh));
      };

      const x = c.getContext("2d")!;
      x.imageSmoothingEnabled = false;
      // The noise, faded back.
      x.fillStyle = "#000";
      x.fillRect(0, 0, W, H);
      x.globalAlpha = 0.5;
      x.drawImage(map, 0, 0, W, H);
      x.globalAlpha = 1;
      // A faint warm glow behind the words.
      x.save();
      x.shadowColor = "rgba(227,166,47,.5)";
      x.shadowBlur = W * 0.028;
      x.fillStyle = "rgba(227,166,47,.14)";
      write(x);
      x.restore();
      // The letters: the same pixels, brightened, kept only inside the words.
      const [mask, mx] = layer();
      mx.fillStyle = "#fff";
      write(mx);
      const [bright, bx] = layer();
      bx.drawImage(map, 0, 0, W, H);
      bx.globalCompositeOperation = "lighter";
      bx.drawImage(map, 0, 0, W, H);
      bx.drawImage(map, 0, 0, W, H);
      bx.fillStyle = "rgba(244,238,227,0.22)";
      bx.fillRect(0, 0, W, H);
      bx.globalCompositeOperation = "destination-in";
      bx.drawImage(mask, 0, 0);
      x.drawImage(bright, 0, 0);
      c.classList.add("shown");
    });
    return () => {
      live = false;
      c.classList.remove("shown");
    };
  }, [found, hidden, lines]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const c = canvas.current!;
    const b = c.getBoundingClientRect();
    return [((e.clientX - b.left) / b.width) * c.width, ((e.clientY - b.top) / b.height) * c.height];
  };

  return (
    <figure className="reveal">
      <div className="reveal-frame" style={{ backgroundImage: `url(${hidden})` }}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={alt}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = null;
            setTouched(true);
            brush(...at(e));
          }}
          onPointerMove={(e) => {
            if (!e.buttons) return;
            brush(...at(e));
            measure();
          }}
          onPointerUp={() => {
            last.current = null;
            measure(true);
          }}
          onPointerLeave={() => (last.current = null)}
        />
        {ready && !found && (
          <span className="reveal-hint" aria-hidden="true">
            {touched ? `Keep going: ${Math.round(Math.min(uncovered / FOUND_AT, 0.99) * 100)}% of the way` : "Drag across the photo to find the message"}
          </span>
        )}
        {found && <canvas ref={words} className="reveal-words" aria-hidden="true" />}
        <p className="visually-hidden" role="status">
          {found ? `Found in the photo: ${lines.join(" ")}` : ""}
        </p>
      </div>
      <figcaption className="reveal-tools">
        <button
          type="button"
          className="link"
          onClick={() => {
            const c = canvas.current!;
            c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
            setTouched(true);
            setUncovered(1);
            setFound(true);
          }}
        >
          Show all of it
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            cover();
            last.current = null;
            setUncovered(0);
            setFound(false);
            setTouched(false);
          }}
        >
          Cover it again
        </button>
        {found && <span className="reveal-note">{note}</span>}
      </figcaption>
    </figure>
  );
}
