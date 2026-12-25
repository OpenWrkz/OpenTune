import { CheckCircle, DownloadSimple, WarningCircle } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { GpuSnapshot } from "../types";

export interface TelemetrySample {
  time: string;
  power_w: number;
  temp_c: number;
  gpu_util_pct: number;
}

interface Props {
  gpu: GpuSnapshot | null;
  history: TelemetrySample[];
  theme: "dark" | "light";
}

export default function TelemetryPage({ gpu, history, theme }: Props) {
  if (!gpu) {
    return (
      <div className="border-t py-16 text-sm" style={{ borderColor: "var(--ed-grid)", color: "var(--ed-sub)" }}>
        Waiting for NVIDIA NVML telemetry...
      </div>
    );
  }

  const exportCsv = () => {
    const header = "time,power_w,temp_c,gpu_util_pct\n";
    const rows = history
      .map((s) => `${s.time},${s.power_w.toFixed(2)},${s.temp_c},${s.gpu_util_pct}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `opentune-telemetry-gpu${gpu.index}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fanLabel =
    gpu.fan_speeds_pct.length > 0 ? `${gpu.fan_speeds_pct.join("% / ")}%` : "N/A";
  const vramPct =
    gpu.vram_total_mb > 0 ? Math.round((gpu.vram_used_mb / gpu.vram_total_mb) * 100) : 0;

  const powerColor = theme === "dark" ? "#7aa2ff" : "#2a6df4";
  const tempColor = theme === "dark" ? "#a4a5a8" : "#5f6062";
  const gridColor = theme === "dark" ? "#232427" : "#e3e3e6";
  const tooltipBg = theme === "dark" ? "#17181b" : "#ffffff";
  const tooltipBorder = theme === "dark" ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";

  const metrics = [
    {
      label: "Power draw",
      value: gpu.power_w !== null ? `${gpu.power_w.toFixed(1)} W` : "N/A",
      sub: `Limit ${gpu.power_limit_w.toFixed(0)} W · range ${gpu.power_min_w.toFixed(0)}–${gpu.power_max_w.toFixed(0)} W`,
    },
    {
      label: "Temperature",
      value: `${gpu.temp_c} °C`,
      sub: `Fans ${fanLabel} · util ${gpu.gpu_util_pct}%`,
    },
    {
      label: "Clocks",
      value: `${gpu.gpu_clock_mhz} MHz`,
      sub: `Memory ${gpu.mem_clock_mhz} MHz`,
    },
    {
      label: "VRAM used",
      value: `${(gpu.vram_used_mb / 1024).toFixed(2)} GiB`,
      sub: `${vramPct}% of ${(gpu.vram_total_mb / 1024).toFixed(1)} GiB`,
    },
  ];

  return (
    <div className="space-y-10">
      <div className="ed-section-header">
        <div>
          <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">telemetry</h1>
          <p className="mt-1.5 flex items-center gap-2 text-xs" style={{ color: "var(--ed-sub)" }}>
            <span className="ed-live-dot" aria-hidden="true" />
            <span>
              {gpu.name} · driver {gpu.driver_version}
            </span>
          </p>
        </div>
        <motion.button whileTap={{ scale: 0.96 }} onClick={exportCsv} className="ed-btn-secondary">
          <DownloadSimple size={14} />
          Export CSV
        </motion.button>
      </div>

      {/* Editorial hairline metric strip (zero boxed cards) */}
      <div
        className="grid grid-cols-2 border-b lg:grid-cols-4"
        style={{ borderColor: "var(--ed-grid)" }}
      >
        {metrics.map((m, idx) => (
          <div
            key={m.label}
            className={`px-1 py-6 transition-colors hover:bg-[var(--ed-hover)] sm:px-5 ${
              idx > 0 ? "lg:border-l" : ""
            } ${idx % 2 === 1 ? "border-l lg:border-l" : ""} ${idx >= 2 ? "border-t lg:border-t-0" : ""}`}
            style={{ borderColor: "var(--ed-grid)" }}
          >
            <div className="text-xs font-medium" style={{ color: "var(--ed-sub)" }}>
              {m.label}
            </div>
            <div className="font-mono-data mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              {m.value}
            </div>
            <div className="mt-1.5 text-[11px]" style={{ color: "var(--ed-faint)" }}>
              {m.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Clean full-width chart section */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold lowercase">
            power & temperature over time
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {gpu.throttle_reasons.length === 0 ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: "var(--ed-ok-soft)", color: "var(--ed-ok)" }}
              >
                <CheckCircle size={13} weight="fill" />
                No throttle
              </span>
            ) : (
              gpu.throttle_reasons.map((r) => (
                <span
                  key={r}
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-data text-[11px]"
                  style={{ backgroundColor: "var(--ed-warn-soft)", color: "var(--ed-warn)" }}
                >
                  <WarningCircle size={13} weight="fill" />
                  {r}
                </span>
              ))
            )}
          </div>
        </div>

        <div className="h-72 w-full pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 8, right: 28, left: -12, bottom: 0 }}>
              <CartesianGrid stroke={gridColor} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="time"
                minTickGap={42}
                stroke={tempColor}
                tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
                axisLine={{ stroke: gridColor }}
                tickLine={false}
              />
              <YAxis
                stroke={tempColor}
                tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: tooltipBg,
                  border: `1px solid ${tooltipBorder}`,
                  borderRadius: "8px",
                  fontSize: "12px",
                  fontFamily: "Space Mono, monospace",
                  color: theme === "dark" ? "#ecebe8" : "#2a2b2c",
                }}
              />
              <Area
                type="monotone"
                dataKey="power_w"
                name="Power (W)"
                stroke={powerColor}
                strokeWidth={2}
                fill={powerColor}
                fillOpacity={0.12}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="temp_c"
                name="Temp (°C)"
                stroke={tempColor}
                strokeWidth={1.75}
                fill={tempColor}
                fillOpacity={0.07}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
