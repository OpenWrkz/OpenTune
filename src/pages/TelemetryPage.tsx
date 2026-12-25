import { DownloadSimple } from "@phosphor-icons/react";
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
}

export default function TelemetryPage({ gpu, history }: Props) {
  if (!gpu) {
    return (
      <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-8 text-sm text-slate-400">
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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Live Telemetry</h2>
          <p className="text-xs text-slate-400">
            {gpu.name} · Driver {gpu.driver_version} · Power range {gpu.power_min_w.toFixed(0)}–
            {gpu.power_max_w.toFixed(0)} W
          </p>
        </div>
        <button
          onClick={exportCsv}
          className="inline-flex items-center gap-2 rounded-md border border-[#283041] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white"
        >
          <DownloadSimple size={14} />
          Export CSV
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard
          label="Power Draw"
          value={`${gpu.power_w.toFixed(1)} W`}
          sub={`Limit ${gpu.power_limit_w.toFixed(0)} W`}
        />
        <MetricCard
          label="GPU Temp"
          value={`${gpu.temp_c} °C`}
          sub={`Fans ${fanLabel}`}
        />
        <MetricCard
          label="Clocks"
          value={`${gpu.gpu_clock_mhz} MHz`}
          sub={`Mem ${gpu.mem_clock_mhz} MHz`}
        />
        <MetricCard
          label="VRAM Used"
          value={`${(gpu.vram_used_mb / 1024).toFixed(2)} GiB`}
          sub={`${vramPct}% of ${(gpu.vram_total_mb / 1024).toFixed(1)} GiB`}
        />
      </div>

      <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Power (W) & Temperature (°C)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {gpu.throttle_reasons.length === 0 ? (
              <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                No throttle
              </span>
            ) : (
              gpu.throttle_reasons.map((r) => (
                <span
                  key={r}
                  className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300"
                >
                  {r}
                </span>
              ))
            )}
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}>
              <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" />
              <XAxis dataKey="time" stroke="#64748B" fontSize={11} />
              <YAxis stroke="#64748B" fontSize={11} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0F1218",
                  border: "1px solid #283041",
                  fontSize: "12px",
                }}
              />
              <Area
                type="monotone"
                dataKey="power_w"
                name="Power (W)"
                stroke="#06B6D4"
                fill="#06B6D4"
                fillOpacity={0.14}
                isAnimationActive={false}
              />
              <Area
                type="monotone"
                dataKey="temp_c"
                name="Temp (°C)"
                stroke="#8B5CF6"
                fill="#8B5CF6"
                fillOpacity={0.1}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-4">
      <div className="text-[11px] uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-1.5 font-mono text-2xl font-semibold text-white tabular-nums">
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-500">{sub}</div>
    </div>
  );
}
