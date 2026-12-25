import { motion } from "framer-motion";
import { useRef } from "react";
import type { FanCurvePoint } from "../types";
import { EASE } from "./ui";

const W = 720;
const H = 340;
const PAD = { left: 44, right: 14, top: 14, bottom: 30 };
const MIN_T = 20;
const MAX_T = 95;

const x = (t: number) => PAD.left + ((t - MIN_T) / (MAX_T - MIN_T)) * (W - PAD.left - PAD.right);
const y = (pct: number) => H - PAD.bottom - (pct / 100) * (H - PAD.top - PAD.bottom);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface Props {
  points: FanCurvePoint[];
  floorPct: number;
  overrideC: number;
  tempC: number | null;
  onChange: (points: FanCurvePoint[]) => void;
}

/** Drag a point, or focus it and use the arrow keys. Points can't cross. */
export default function FanChart({ points, floorPct, overrideC, tempC, onChange }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);

  const move = (i: number, temp: number, pct: number) => {
    const lo = i > 0 ? points[i - 1].temp_c + 1 : MIN_T;
    const hi = i < points.length - 1 ? points[i + 1].temp_c - 1 : MAX_T;
    const next = {
      temp_c: Math.round(clamp(temp, lo, hi)),
      fan_pct: Math.round(clamp(pct, 0, 100)),
    };
    if (next.temp_c === points[i].temp_c && next.fan_pct === points[i].fan_pct) return;
    onChange(points.map((p, j) => (j === i ? next : p)));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (dragging.current === null || !svg.current) return;
    const box = svg.current.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const py = ((e.clientY - box.top) / box.height) * H;
    move(
      dragging.current,
      MIN_T + ((px - PAD.left) / (W - PAD.left - PAD.right)) * (MAX_T - MIN_T),
      ((H - PAD.bottom - py) / (H - PAD.top - PAD.bottom)) * 100
    );
  };

  const onKeyDown = (i: number) => (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step) return;
    e.preventDefault();
    move(i, points[i].temp_c + step[0], points[i].fan_pct + step[1]);
  };

  // What the fans really do: never below the floor, flat past either end.
  const applied = points.map((p) => ({ t: p.temp_c, pct: Math.max(floorPct, p.fan_pct) }));
  const line = [
    `M${x(MIN_T)} ${y(applied[0].pct)}`,
    ...applied.map((p) => `L${x(p.t)} ${y(p.pct)}`),
    `L${x(MAX_T)} ${y(applied[applied.length - 1].pct)}`,
  ].join(" ");

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${W} ${H}`}
      className="w-full touch-none select-none"
      onPointerMove={onPointerMove}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
    >
      {[0, 25, 50, 75, 100].map((pct) => (
        <g key={pct}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(pct)} y2={y(pct)} stroke="var(--ed-grid)" />
          <text x={PAD.left - 10} y={y(pct) + 4} textAnchor="end" className="font-mono-data" fontSize={11} fill="var(--ed-faint)">
            {pct}%
          </text>
        </g>
      ))}
      {[20, 40, 60, 80].map((t) => (
        <text key={t} x={x(t)} y={H - 8} textAnchor="middle" className="font-mono-data" fontSize={11} fill="var(--ed-faint)">
          {t}°C
        </text>
      ))}

      <motion.rect
        initial={false}
        animate={{ x: x(overrideC), width: x(MAX_T) - x(overrideC) }}
        transition={{ duration: 0.24, ease: EASE }}
        y={PAD.top}
        height={H - PAD.top - PAD.bottom}
        fill="var(--ed-warn-soft)"
      />
      <text x={x(MAX_T) - 6} y={H - PAD.bottom - 8} textAnchor="end" fontSize={11} fill="var(--ed-warn)">
        driver takes over
      </text>

      <path d={`${line} L${x(MAX_T)} ${y(0)} L${x(MIN_T)} ${y(0)} Z`} fill="var(--ed-accent-soft)" />
      <path d={line} fill="none" stroke="var(--ed-accent)" strokeWidth={2.5} strokeLinejoin="round" />

      {tempC !== null && (
        <motion.g
          initial={false}
          animate={{ x: x(clamp(tempC, MIN_T, MAX_T)) }}
          transition={{ duration: 0.8, ease: EASE }}
        >
          <line y1={PAD.top} y2={H - PAD.bottom} stroke="var(--ed-text)" strokeDasharray="3 5" opacity={0.55} />
          <text x={-8} y={PAD.top + 10} textAnchor="end" className="font-mono-data" fontSize={11} fill="var(--ed-text)">
            now {tempC}°C
          </text>
        </motion.g>
      )}

      {points.map((p, i) => (
        <g
          key={i}
          role="slider"
          tabIndex={0}
          aria-label={`Point ${i + 1}`}
          aria-valuenow={p.fan_pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={`${p.fan_pct}% at ${p.temp_c} degrees`}
          onKeyDown={onKeyDown(i)}
          onPointerDown={(e) => {
            svg.current?.setPointerCapture(e.pointerId);
            dragging.current = i;
          }}
          className="group cursor-grab outline-none active:cursor-grabbing"
        >
          <circle cx={x(p.temp_c)} cy={y(p.fan_pct)} r={18} fill="transparent" />
          <circle
            cx={x(p.temp_c)}
            cy={y(p.fan_pct)}
            r={13}
            fill="var(--ed-accent)"
            className="opacity-0 transition-opacity duration-150 group-hover:opacity-20 group-focus-visible:opacity-40"
          />
          <circle cx={x(p.temp_c)} cy={y(p.fan_pct)} r={6.5} fill="var(--ed-accent)" stroke="var(--ed-bg)" strokeWidth={2.5} />
        </g>
      ))}
    </svg>
  );
}
