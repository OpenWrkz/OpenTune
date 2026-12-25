import {
  ArrowCounterClockwise,
  CheckCircle,
  Lightning,
  ShieldCheck,
  Warning,
} from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { applyTuning, resetGpu, setReduceOnly } from "../api";
import type { ApplyResult, GpuSnapshot, SafetyState } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  safety: SafetyState | null;
  onSafetyChange: (next: SafetyState) => void;
}

export default function TuningPage({ gpu, safety, onSafetyChange }: Props) {
  const [powerW, setPowerW] = useState(115);
  const [maxClock, setMaxClock] = useState<string>("");
  const [coreOffset, setCoreOffset] = useState(0);
  const [memOffset, setMemOffset] = useState(0);
  const [status, setStatus] = useState<ApplyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (gpu) {
      setPowerW(Math.round(gpu.power_limit_w));
    }
  }, [gpu?.index]);

  if (!gpu) {
    return (
      <div className="border-t py-16 text-sm" style={{ borderColor: "var(--ed-grid)", color: "var(--ed-sub)" }}>
        No GPU detected via NVML.
      </div>
    );
  }

  const reduceOnly = safety?.config.reduce_only ?? true;
  const maxAllowedPower = reduceOnly ? Math.min(gpu.power_default_w, gpu.power_max_w) : gpu.power_max_w;

  const applyPresetUndervolt = () => {
    setPowerW(Math.round(Math.max(gpu.power_min_w, gpu.power_default_w * 0.85)));
    setCoreOffset(120);
    setMaxClock("2400");
  };

  const handleApply = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await applyTuning({
        gpu_index: gpu.index,
        power_limit_w: powerW,
        max_gpu_clock_mhz: maxClock.trim() ? Number(maxClock) : null,
        core_offset_mhz: coreOffset,
        mem_offset_mhz: memOffset,
        fan_mode: { mode: "auto" },
      });
      setStatus(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await resetGpu(gpu.index);
      setPowerW(Math.round(gpu.power_default_w));
      setMaxClock("");
      setCoreOffset(0);
      setMemOffset(0);
      setStatus(res);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleReduceOnly = async () => {
    try {
      const next = await setReduceOnly(!reduceOnly);
      onSafetyChange(next);
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="space-y-8">
      <div className="ed-section-header">
        <div>
          <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">tuning</h1>
          <p className="mt-1.5 text-xs" style={{ color: "var(--ed-sub)" }}>
            Public NVML writes only. Values are clamped to hardware limits before apply.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={applyPresetUndervolt}
            className="ed-btn-secondary"
          >
            <Lightning size={14} />
            Efficiency Undervolt
          </motion.button>

          <button
            type="button"
            role="switch"
            aria-checked={reduceOnly}
            onClick={toggleReduceOnly}
            className="ed-btn-secondary gap-2.5"
          >
            <ShieldCheck
              size={14}
              style={{ color: reduceOnly ? "var(--ed-ok)" : "var(--ed-warn)" }}
            />
            <span>{reduceOnly ? "Reduce-only" : "Unlocked"}</span>
            <span
              className="relative inline-flex h-4 w-7 items-center rounded-full transition-colors"
              style={{
                backgroundColor: reduceOnly ? "var(--ed-ok)" : "var(--ed-surface-border)",
              }}
            >
              <motion.span
                layout
                transition={{ type: "spring", stiffness: 500, damping: 34 }}
                className="h-3 w-3 rounded-full"
                style={{
                  backgroundColor: "var(--ed-bg)",
                  marginLeft: reduceOnly ? "14px" : "2px",
                }}
              />
            </span>
          </button>
        </div>
      </div>

      {safety?.recovered_from_crash && (
        <div
          className="flex items-start gap-2.5 border-b pb-4 text-xs"
          style={{ borderColor: "var(--ed-grid)", color: "var(--ed-warn)" }}
        >
          <Warning size={15} className="mt-0.5 shrink-0" />
          <span>
            The crash sentinel detected an incomplete apply from the previous session and reset
            GPU 0 to driver defaults.
          </span>
        </div>
      )}

      {/* Editorial #experience-style horizontal tuning rows */}
      <div className="divide-y border-b" style={{ borderColor: "var(--ed-grid)" }}>
        <TuningRow
          title="Power limit"
          description={`Min ${gpu.power_min_w.toFixed(0)} W · Default ${gpu.power_default_w.toFixed(0)} W · Allowed max ${maxAllowedPower.toFixed(0)} W`}
          readout={`${powerW} W`}
        >
          <input
            type="range"
            aria-label="Power limit"
            min={Math.floor(gpu.power_min_w)}
            max={Math.ceil(maxAllowedPower)}
            value={Math.min(powerW, Math.ceil(maxAllowedPower))}
            onChange={(e) => setPowerW(Number(e.target.value))}
            className="ed-slider"
          />
        </TuningRow>

        <TuningRow
          title="Max GPU clock cap"
          description="Combine a positive core offset with a clock cap for a safe voltage reduction without private NVAPI."
          readout={maxClock.trim() ? `${maxClock} MHz` : "auto"}
        >
          <input
            type="number"
            aria-label="Max GPU clock cap in MHz"
            placeholder="Unset (driver boost)"
            value={maxClock}
            onChange={(e) => setMaxClock(e.target.value)}
            className="ed-input font-mono-data w-full"
          />
        </TuningRow>

        <TuningRow
          title="Core clock offset"
          description={`Shifts the boost curve up or down. Clamped to -300 to +${reduceOnly ? 150 : 300} MHz in current mode.`}
          readout={`${coreOffset >= 0 ? "+" : ""}${coreOffset} MHz`}
        >
          <input
            type="range"
            aria-label="Core clock offset"
            min={-300}
            max={reduceOnly ? 150 : 300}
            step={15}
            value={coreOffset}
            onChange={(e) => setCoreOffset(Number(e.target.value))}
            className="ed-slider"
          />
        </TuningRow>

        <TuningRow
          title="Memory clock offset"
          description="Raising memory bandwidth can increase local LLM decode tokens/sec at the same power cap."
          readout={`${memOffset >= 0 ? "+" : ""}${memOffset} MHz`}
        >
          <input
            type="range"
            aria-label="Memory clock offset"
            min={-500}
            max={reduceOnly ? 500 : 1500}
            step={25}
            value={memOffset}
            onChange={(e) => setMemOffset(Number(e.target.value))}
            className="ed-slider"
          />
        </TuningRow>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <motion.button
          whileTap={{ scale: 0.96 }}
          disabled={busy}
          onClick={handleApply}
          className="ed-btn-primary"
        >
          {busy ? "Applying..." : "Apply to GPU"}
        </motion.button>
        <motion.button
          whileTap={{ scale: 0.96 }}
          disabled={busy}
          onClick={handleReset}
          className="ed-btn-secondary"
        >
          <ArrowCounterClockwise size={14} />
          Reset to Defaults
        </motion.button>
      </div>

      {error && (
        <div
          className="flex items-start gap-2 border-t pt-4 text-xs"
          style={{ borderColor: "var(--ed-grid)", color: "var(--ed-danger)" }}
        >
          <Warning size={14} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {status && (
        <div
          className="space-y-1.5 border-t pt-4 text-xs"
          style={{ borderColor: "var(--ed-grid)" }}
        >
          <div className="flex items-center gap-2 font-medium">
            {status.elevation_required ? (
              <Warning size={14} style={{ color: "var(--ed-warn)" }} />
            ) : (
              <CheckCircle size={14} style={{ color: "var(--ed-ok)" }} />
            )}
            <span>
              {status.elevation_required
                ? "Administrator rights are required to write NVML settings."
                : "Applied to GPU."}
            </span>
          </div>
          {status.warnings.map((w, i) => (
            <div key={i} className="pl-5" style={{ color: "var(--ed-warn)" }}>
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TuningRow({
  title,
  description,
  readout,
  children,
}: {
  title: string;
  description: string;
  readout: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="grid grid-cols-1 items-center gap-4 py-6 transition-colors hover:bg-[var(--ed-hover)] md:grid-cols-12 md:px-2"
      style={{ borderColor: "var(--ed-grid)" }}
    >
      <div className="md:col-span-5">
        <div className="text-sm font-semibold">{title}</div>
        <div className="mt-1 text-xs leading-relaxed" style={{ color: "var(--ed-sub)" }}>
          {description}
        </div>
      </div>
      <div className="md:col-span-5">{children}</div>
      <div className="font-mono-data text-sm font-semibold md:col-span-2 md:text-right">
        {readout}
      </div>
    </div>
  );
}
