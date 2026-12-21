import { formatBytes } from "../api";

type Props = { used: number; capacity: number };

/** How much of the picture the message fills: the spectrum grows as the message does. */
export function CapacityMeter({ used, capacity }: Props) {
  const share = capacity > 0 ? used / capacity : 1;
  const over = used > capacity;
  const pct = Math.min(100, Math.max(used > 0 ? 1.5 : 0, share * 100));
  return (
    <div className={`meter ${over ? "over" : ""}`}>
      <div
        className="meter-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={Math.min(used, capacity)}
        aria-label="Space used in the picture"
      >
        <div className="meter-fill" style={{ width: `${pct}%`, ["--fill" as string]: Math.max(pct, 1) }} />
      </div>
      <p className="meter-text">
        {over
          ? `Too long by ${formatBytes(used - capacity)}. Shorten it, use a larger picture, or pick a mode with more space.`
          : `${formatBytes(used)} of ${formatBytes(capacity)} used`}
      </p>
    </div>
  );
}
