import { useId } from "react";

/**
 * A serif H whose crossbar is the four hues: the message runs through the middle.
 * The tile follows the theme (--logo-tile, --logo-letter), so it reads on paper, at night and on the dark stage.
 */
export function Logo({ size = 28 }: { size?: number }) {
  const band = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo">
      <defs>
        <linearGradient id={band} x1="0" x2="1">
          <stop offset="0" stopColor="var(--hue-1)" />
          <stop offset=".35" stopColor="var(--hue-2)" />
          <stop offset=".65" stopColor="var(--hue-3)" />
          <stop offset="1" stopColor="var(--hue-4)" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="26" height="26" rx="5" fill="var(--logo-tile, var(--ink))" />
      <g fill="var(--logo-letter, var(--paper))">
        <rect x="10" y="9" width="2.6" height="14" />
        <rect x="19.4" y="9" width="2.6" height="14" />
        <rect x="8.2" y="8.3" width="6.2" height="1.4" rx=".3" />
        <rect x="17.6" y="8.3" width="6.2" height="1.4" rx=".3" />
        <rect x="8.2" y="22.3" width="6.2" height="1.4" rx=".3" />
        <rect x="17.6" y="22.3" width="6.2" height="1.4" rx=".3" />
      </g>
      <rect x="12.6" y="14.6" width="6.8" height="2.8" fill={`url(#${band})`} />
    </svg>
  );
}
