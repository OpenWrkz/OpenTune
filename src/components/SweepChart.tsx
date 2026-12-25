import { motion } from "framer-motion";
import type { SweepPoint } from "../types";
import { EASE } from "./ui";

const W = 960;
const H = 300;
const PAD = { left: 58, right: 28, top: 30, bottom: 40 };

/** Round steps (1, 2, 5, 10...) that cover the range in about four ticks. */
function ticks(lo: number, hi: number) {
  const raw = (hi - lo) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 0.001; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

function range(values: number[], minSpan: number) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = Math.max(minSpan, (hi - lo) * 0.2);
  return [Math.max(0, lo - pad), hi + pad] as const;
}

export default function SweepChart({ points, retention }: { points: SweepPoint[]; retention: number }) {
  const best = Math.max(...points.map((p) => p.decode_tps));
  const target = (best * retention) / 100;
  const [x0, x1] = range(points.map((p) => p.avg_power_w), 5);
  const [y0, y1] = range([...points.map((p) => p.decode_tps), target], best * 0.02);
  const x = (v: number) => PAD.left + ((v - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - ((v - y0) / (y1 - y0)) * (H - PAD.top - PAD.bottom);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.avg_power_w)} ${y(p.decode_tps)}`).join(" ");

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Average watts against tokens per second">
      <rect x={PAD.left} y={PAD.top} width={W - PAD.left - PAD.right} height={Math.max(0, y(target) - PAD.top)} fill="var(--ed-ok-soft)" />
      <text x={PAD.left + 8} y={y(target) - 8} fontSize={11} fill="var(--ed-ok)">
        keeps {retention}% of full speed
      </text>
      {ticks(y0, y1).map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--ed-grid)" />
          <text x={PAD.left - 10} y={y(v) + 4} textAnchor="end" fontSize={11} className="font-mono-data" fill="var(--ed-faint)">
            {v}
          </text>
        </g>
      ))}
      {ticks(x0, x1).map((v) => (
        <text key={v} x={x(v)} y={H - 18} textAnchor="middle" fontSize={11} className="font-mono-data" fill="var(--ed-faint)">
          {v} W
        </text>
      ))}
      <text x={PAD.left - 10} y={14} textAnchor="end" fontSize={11} fill="var(--ed-faint)">
        tok/s
      </text>

      <motion.path
        key={points.length}
        initial={{ opacity: 0.4 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        d={line}
        fill="none"
        stroke="var(--ed-accent)"
        strokeWidth={2}
        opacity={0.6}
      />
      {points.map((p) => (
        <motion.g
          key={p.power_limit_w}
          initial={{ opacity: 0, x: x(p.avg_power_w), y: y(p.decode_tps) - 10 }}
          animate={{ opacity: 1, x: x(p.avg_power_w), y: y(p.decode_tps) }}
          transition={{ duration: 0.4, ease: EASE }}
        >
          {p.is_winner && (
            <motion.circle
              initial={{ r: 6, opacity: 0 }}
              animate={{ r: 15, opacity: 0.25 }}
              transition={{ duration: 0.5, ease: EASE, delay: 0.15 }}
              fill="var(--ed-ok)"
            />
          )}
          <circle r={6.5} fill={p.is_winner ? "var(--ed-ok)" : "var(--ed-accent)"} stroke="var(--ed-bg)" strokeWidth={2.5} />
          <text y={26} textAnchor="middle" fontSize={11} className="font-mono-data" fill={p.is_winner ? "var(--ed-ok)" : "var(--ed-sub)"}>
            {p.power_limit_w.toFixed(0)} W
          </text>
        </motion.g>
      ))}
    </svg>
  );
}
