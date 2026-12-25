import { FloppyDisk } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { saveFanCurve } from "../api";
import type { FanCurvePoint, GpuSnapshot } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  theme: "dark" | "light";
  onSaved: () => void;
}

const DEFAULT_POINTS: FanCurvePoint[] = [
  { temp_c: 35, fan_pct: 30 },
  { temp_c: 55, fan_pct: 45 },
  { temp_c: 70, fan_pct: 68 },
  { temp_c: 80, fan_pct: 88 },
  { temp_c: 85, fan_pct: 100 },
];

export default function FansPage({ gpu, theme, onSaved }: Props) {
  const [points, setPoints] = useState<FanCurvePoint[]>(DEFAULT_POINTS);
  const [hysteresis, setHysteresis] = useState(3);
  const [floorPct, setFloorPct] = useState(30);
  const [overrideC, setOverrideC] = useState(85);
  const [status, setStatus] = useState<string | null>(null);

  const handleSaveCurve = async () => {
    try {
      await saveFanCurve(
        { points: [...points].sort((a, b) => a.temp_c - b.temp_c), hysteresis_c: hysteresis },
        floorPct,
        overrideC
      );
      onSaved();
      setStatus("Fan curve saved to active profile.");
    } catch (e) {
      setStatus(String(e));
    }
  };

  const updatePoint = (idx: number, field: "temp_c" | "fan_pct", value: number) => {
    setPoints((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p))
    );
  };

  const sorted = [...points].sort((a, b) => a.temp_c - b.temp_c);
  const accent = theme === "dark" ? "#7aa2ff" : "#2a6df4";
  const warn = theme === "dark" ? "#fbbf24" : "#b45309";
  const muted = theme === "dark" ? "#84858a" : "#6e7074";
  const grid = theme === "dark" ? "#232427" : "#e3e3e6";

  return (
    <div className="space-y-8">
      <div className="ed-section-header">
        <div>
          <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">fan curve</h1>
          <p className="mt-1.5 text-xs" style={{ color: "var(--ed-sub)" }}>
            Software curve with hysteresis, minimum floor, and firmware auto override at{" "}
            {overrideC} °C. Restores default fan policy on exit or crash.
          </p>
        </div>
        <motion.button whileTap={{ scale: 0.96 }} onClick={handleSaveCurve} className="ed-btn-primary">
          <FloppyDisk size={14} />
          Save Curve
        </motion.button>
      </div>
      {status && (
        <div className="text-xs" style={{ color: "var(--ed-ok)" }}>
          {status}
        </div>
      )}

      <div className="grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sorted} margin={{ top: 12, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="temp_c"
                  unit="°C"
                  stroke={muted}
                  tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
                  type="number"
                  domain={[20, 95]}
                  axisLine={{ stroke: grid }}
                  tickLine={false}
                />
                <YAxis
                  unit="%"
                  stroke={muted}
                  tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
                  domain={[0, 100]}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: theme === "dark" ? "#17181b" : "#ffffff",
                    border: `1px solid ${grid}`,
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontFamily: "Space Mono, monospace",
                  }}
                />
                {gpu && (
                  <ReferenceLine
                    x={gpu.temp_c}
                    stroke={accent}
                    strokeDasharray="4 4"
                    label={{
                      value: `${gpu.temp_c}°C`,
                      fill: accent,
                      fontSize: 11,
                      position: "insideTopLeft",
                    }}
                  />
                )}
                <ReferenceLine
                  x={overrideC}
                  stroke={warn}
                  label={{
                    value: "auto override",
                    fill: warn,
                    fontSize: 10,
                    position: "insideTopRight",
                  }}
                />
                <Line
                  type="linear"
                  dataKey="fan_pct"
                  name="Fan %"
                  stroke={accent}
                  strokeWidth={2}
                  dot={{ r: 4, fill: accent, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div
          className="space-y-6 border-t pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
          style={{ borderColor: "var(--ed-grid)" }}
        >
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span style={{ color: "var(--ed-sub)" }}>Hysteresis</span>
              <span className="font-mono-data font-semibold">{hysteresis} °C</span>
            </div>
            <input
              type="range"
              aria-label="Hysteresis"
              min={0}
              max={10}
              value={hysteresis}
              onChange={(e) => setHysteresis(Number(e.target.value))}
              className="ed-slider"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span style={{ color: "var(--ed-sub)" }}>Minimum floor</span>
              <span className="font-mono-data font-semibold">{floorPct}%</span>
            </div>
            <input
              type="range"
              aria-label="Minimum fan floor"
              min={0}
              max={60}
              value={floorPct}
              onChange={(e) => setFloorPct(Number(e.target.value))}
              className="ed-slider"
            />
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span style={{ color: "var(--ed-sub)" }}>Thermal auto override</span>
              <span className="font-mono-data font-semibold" style={{ color: "var(--ed-warn)" }}>
                {overrideC} °C
              </span>
            </div>
            <input
              type="range"
              aria-label="Thermal auto override"
              min={70}
              max={92}
              value={overrideC}
              onChange={(e) => setOverrideC(Number(e.target.value))}
              className="ed-slider"
            />
          </div>

          <div className="space-y-2 border-t pt-5" style={{ borderColor: "var(--ed-grid)" }}>
            <div className="grid grid-cols-2 gap-2 text-[11px]" style={{ color: "var(--ed-faint)" }}>
              <span>Temp (°C)</span>
              <span>Fan (%)</span>
            </div>
            {points.map((pt, idx) => (
              <div key={idx} className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  aria-label={`Point ${idx + 1} temperature`}
                  value={pt.temp_c}
                  onChange={(e) => updatePoint(idx, "temp_c", Number(e.target.value))}
                  className="ed-input font-mono-data !py-1"
                />
                <input
                  type="number"
                  aria-label={`Point ${idx + 1} fan percent`}
                  value={pt.fan_pct}
                  onChange={(e) => updatePoint(idx, "fan_pct", Number(e.target.value))}
                  className="ed-input font-mono-data !py-1"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
