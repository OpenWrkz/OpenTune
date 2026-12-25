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
import type { FanCurvePoint, GpuSnapshot } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
}

const DEFAULT_POINTS: FanCurvePoint[] = [
  { temp_c: 35, fan_pct: 30 },
  { temp_c: 55, fan_pct: 45 },
  { temp_c: 70, fan_pct: 68 },
  { temp_c: 80, fan_pct: 88 },
  { temp_c: 85, fan_pct: 100 },
];

export default function FansPage({ gpu }: Props) {
  const [points, setPoints] = useState<FanCurvePoint[]>(DEFAULT_POINTS);
  const [hysteresis, setHysteresis] = useState(3);
  const [floorPct, setFloorPct] = useState(30);
  const [overrideC, setOverrideC] = useState(85);

  const updatePoint = (idx: number, field: "temp_c" | "fan_pct", value: number) => {
    setPoints((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p))
    );
  };

  const sorted = [...points].sort((a, b) => a.temp_c - b.temp_c);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-white">GPU Fan Curve</h2>
        <p className="text-xs text-slate-400">
          Software curve with hysteresis, minimum floor, and mandatory firmware auto override at{" "}
          {overrideC} °C. Default fan policy is restored on exit or crash.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-4 lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sorted}>
                <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" />
                <XAxis
                  dataKey="temp_c"
                  unit="°C"
                  stroke="#64748B"
                  fontSize={11}
                  type="number"
                  domain={[20, 95]}
                />
                <YAxis unit="%" stroke="#64748B" fontSize={11} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0F1218",
                    border: "1px solid #283041",
                    fontSize: "12px",
                  }}
                />
                {gpu && (
                  <ReferenceLine
                    x={gpu.temp_c}
                    stroke="#06B6D4"
                    strokeDasharray="4 4"
                    label={{ value: `${gpu.temp_c}°C`, fill: "#06B6D4", fontSize: 11 }}
                  />
                )}
                <ReferenceLine
                  x={overrideC}
                  stroke="#F59E0B"
                  label={{ value: "Auto override", fill: "#F59E0B", fontSize: 10 }}
                />
                <Line
                  type="linear"
                  dataKey="fan_pct"
                  name="Fan %"
                  stroke="#8B5CF6"
                  strokeWidth={2}
                  dot={{ r: 4, fill: "#06B6D4" }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-[#1F2430] bg-[#12151B] p-4">
          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Hysteresis</span>
              <span className="font-mono text-cyan-300">{hysteresis} °C</span>
            </div>
            <input
              type="range"
              min={0}
              max={10}
              value={hysteresis}
              onChange={(e) => setHysteresis(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Minimum Fan Floor</span>
              <span className="font-mono text-cyan-300">{floorPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={60}
              value={floorPct}
              onChange={(e) => setFloorPct(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Firmware Auto Override</span>
              <span className="font-mono text-amber-300">{overrideC} °C</span>
            </div>
            <input
              type="range"
              min={70}
              max={92}
              value={overrideC}
              onChange={(e) => setOverrideC(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
          </div>

          <div className="space-y-2 border-t border-[#1F2430] pt-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Curve Points</div>
            {points.map((pt, idx) => (
              <div key={idx} className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  value={pt.temp_c}
                  onChange={(e) => updatePoint(idx, "temp_c", Number(e.target.value))}
                  className="rounded border border-[#283041] bg-[#0B0D10] px-2 py-1 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  value={pt.fan_pct}
                  onChange={(e) => updatePoint(idx, "fan_pct", Number(e.target.value))}
                  className="rounded border border-[#283041] bg-[#0B0D10] px-2 py-1 font-mono text-xs text-white"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
