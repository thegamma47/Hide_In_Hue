export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="logo-band" x1="0" x2="1">
          <stop offset="0" stopColor="var(--hue-1)" />
          <stop offset=".35" stopColor="var(--hue-2)" />
          <stop offset=".65" stopColor="var(--hue-3)" />
          <stop offset="1" stopColor="var(--hue-4)" />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="26" height="26" rx="5" fill="var(--ink)" />
      <rect x="8" y="14" width="16" height="4" rx="1" fill="url(#logo-band)" />
    </svg>
  );
}
