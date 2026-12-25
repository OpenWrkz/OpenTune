import { DownloadSimple } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import LiveChart from "../components/LiveChart";
import { EmptyState, PageHeader, Ticker } from "../components/ui";
import type { GpuSnapshot } from "../types";

export interface TelemetrySample {
  time: string;
  power_w: number | null;
  temp_c: number;
  gpu_util_pct: number;
}

export const HISTORY = 60;

const THROTTLE: Record<string, string> = {
  SW_POWER_CAP: "At its power limit",
  HW_SLOWDOWN: "Hardware slowdown",
  HW_THERMAL_SLOWDOWN: "Too hot, slowing down",
  SW_THERMAL_SLOWDOWN: "Too hot, slowing down",
  HW_POWER_BRAKE_SLOWDOWN: "Power supply limit",
  SYNC_BOOST: "Synced with another GPU",
};

interface Props {
  gpu: GpuSnapshot | null;
  error: string | null;
  history: TelemetrySample[];
}

export default function TelemetryPage({ gpu, error, history }: Props) {
  if (!gpu) {
    if (!error) return null;
    return (
      <EmptyState title="No NVIDIA GPU found">
        OpenTune needs an NVIDIA card and its driver. If you have both, restart your PC and open OpenTune
        again. The driver said: {error}
      </EmptyState>
    );
  }

  const exportCsv = () => {
    const rows = history.map((s) => [s.time, s.power_w?.toFixed(2) ?? "", s.temp_c, s.gpu_util_pct].join(","));
    const blob = new Blob([["time,power_w,temp_c,gpu_util_pct", ...rows].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `opentune-telemetry-gpu${gpu.index}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const times = history.map((s) => s.time);
  const power = history.filter((s) => s.power_w !== null);
  const reasons = [...new Set(gpu.throttle_reasons.map((r) => THROTTLE[r] ?? r))];
  const vramTotal = gpu.vram_total_mb / 1024;

  const metrics = [
    {
      label: "Power",
      value: gpu.power_w === null ? "N/A" : <Ticker value={gpu.power_w} format={(v) => `${v.toFixed(0)} W`} />,
      sub: gpu.power_w === null ? "This card doesn't report it" : `Limit ${gpu.power_limit_w.toFixed(0)} W`,
    },
    {
      label: "Temperature",
      value: <Ticker value={gpu.temp_c} format={(v) => `${v.toFixed(0)} °C`} />,
      sub: gpu.fan_speeds_pct.length ? `Fans ${gpu.fan_speeds_pct.join("% / ")}%` : "Fan speed not reported",
    },
    {
      label: "Core clock",
      value: <Ticker value={gpu.gpu_clock_mhz} format={(v) => `${v.toFixed(0)} MHz`} />,
      sub: `Memory ${gpu.mem_clock_mhz} MHz`,
    },
    {
      label: "Memory used",
      value: <Ticker value={gpu.vram_used_mb / 1024} format={(v) => `${v.toFixed(1)} GB`} />,
      sub: `Of ${vramTotal.toFixed(0)} GB, GPU ${gpu.gpu_util_pct}% busy`,
    },
  ];

  return (
    <div className="space-y-10">
      <PageHeader
        title="telemetry"
        action={
          <motion.button whileTap={{ scale: 0.96 }} onClick={exportCsv} disabled={!history.length} className="ed-btn-secondary">
            <DownloadSimple size={14} />
            Export CSV
          </motion.button>
        }
      >
        <span className="inline-flex items-center gap-2">
          <span className="ed-live-dot" aria-hidden="true" />
          {gpu.name}, driver {gpu.driver_version}
        </span>
      </PageHeader>

      <dl className="grid grid-cols-2 border-b lg:grid-cols-4" style={{ borderColor: "var(--ed-grid)" }}>
        {metrics.map((m, i) => (
          <div
            key={m.label}
            className={`px-5 pb-7 pt-1 ${i % 2 ? "border-l" : ""} ${i === 2 ? "lg:border-l" : ""} ${i > 1 ? "max-lg:border-t max-lg:pt-6" : ""} ${i === 0 ? "lg:pl-0" : ""}`}
            style={{ borderColor: "var(--ed-grid)" }}
          >
            <dt className="text-xs font-medium" style={{ color: "var(--ed-sub)" }}>
              {m.label}
            </dt>
            <dd className="font-display mt-2 text-4xl font-bold tabular-nums">{m.value}</dd>
            <dd className="mt-1.5 text-xs" style={{ color: "var(--ed-faint)" }}>
              {m.sub}
            </dd>
          </div>
        ))}
      </dl>

      <p className="flex items-center gap-2.5 text-sm" style={{ color: reasons.length ? "var(--ed-warn)" : "var(--ed-ok)" }}>
        <span className="h-2 w-2 rounded-full bg-current" />
        {reasons.length ? reasons.join(", ") : "Running freely, nothing is holding it back"}
      </p>

      <div className="grid gap-10 lg:grid-cols-2">
        {power.length > 0 && (
          <LiveChart
            title="Power"
            unit="W"
            values={power.map((s) => s.power_w!)}
            times={power.map((s) => s.time)}
            capacity={HISTORY}
            color="var(--ed-accent)"
            limit={{ value: gpu.power_limit_w, label: `${gpu.power_limit_w.toFixed(0)} W limit` }}
          />
        )}
        <LiveChart title="Temperature" unit="°C" values={history.map((s) => s.temp_c)} times={times} capacity={HISTORY} color="var(--ed-warn)" />
      </div>
    </div>
  );
}
