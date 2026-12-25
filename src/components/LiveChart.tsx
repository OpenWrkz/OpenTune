import { useId, useState } from "react";

const W = 1000;
const H = 150;

interface Props {
  title: string;
  unit: string;
  values: number[];
  times: string[];
  /** How many samples fill the width. */
  capacity: number;
  color: string;
  /** A dashed reference line, such as the current power limit. */
  limit?: { value: number; label: string };
}

/** The newest sample sits at the right edge; hover to read any moment. */
export default function LiveChart({ title, unit, values, times, capacity, color, limit }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const gradient = useId();

  const all = limit ? [...values, limit.value] : values;
  const low = Math.min(...all);
  const high = Math.max(...all);
  const pad = Math.max(2, (high - low) * 0.18);
  const min = Math.max(0, Math.floor(low - pad));
  const max = Math.ceil(high + pad);

  const x = (i: number) => W - ((values.length - 1 - i) / (capacity - 1)) * W;
  const y = (v: number) => H - ((v - min) / Math.max(1, max - min)) * H;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const shown = hover !== null && hover < values.length ? hover : values.length - 1;

  const onMove = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const fromRight = ((box.right - e.clientX) / box.width) * (capacity - 1);
    const i = Math.round(values.length - 1 - fromRight);
    setHover(i >= 0 ? Math.min(i, values.length - 1) : null);
  };

  return (
    <figure>
      <figcaption className="mb-3 flex items-baseline justify-between text-sm font-medium">
        <span>{title}</span>
        <span className="font-mono-data text-xs" style={{ color: "var(--ed-sub)" }}>
          {values.length > 0 && `${hover !== null ? `${times[shown]}  ` : ""}${values[shown].toFixed(values[shown] % 1 ? 1 : 0)} ${unit}`}
        </span>
      </figcaption>
      <div className="flex gap-3">
        <div className="font-mono-data flex w-9 flex-col justify-between text-right text-[11px]" style={{ color: "var(--ed-faint)" }}>
          <span>{values.length > 0 && max}</span>
          <span>{values.length > 0 && min}</span>
        </div>
        <div
          className="relative h-32 flex-1 border-b"
          style={{ borderColor: "var(--ed-surface-border)" }}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity={0.2} />
                <stop offset="1" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            {limit && (
              <line x1={0} x2={W} y1={y(limit.value)} y2={y(limit.value)} stroke="var(--ed-faint)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            )}
            {values.length > 1 && (
              <>
                <path d={`${line} L${W} ${H} L${x(0)} ${H} Z`} fill={`url(#${gradient})`} />
                <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              </>
            )}
            {hover !== null && (
              <line x1={x(shown)} x2={x(shown)} y1={0} y2={H} stroke="var(--ed-sub)" vectorEffect="non-scaling-stroke" />
            )}
          </svg>
          {limit && (
            <span className="absolute left-0 text-[11px]" style={{ top: `calc(${(y(limit.value) / H) * 100}% - 18px)`, color: "var(--ed-faint)" }}>
              {limit.label}
            </span>
          )}
          {values.length > 0 && (
            <span
              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{ left: `${(x(shown) / W) * 100}%`, top: `${(y(values[shown]) / H) * 100}%`, backgroundColor: color, boxShadow: "0 0 0 3px var(--ed-bg)" }}
            />
          )}
        </div>
      </div>
    </figure>
  );
}
