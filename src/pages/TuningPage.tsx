import { ArrowCounterClockwise, Lightning, ShieldCheck, Warning } from "@phosphor-icons/react";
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
      <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-8 text-sm text-slate-400">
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Power & Clock Tuning</h2>
          <p className="text-xs text-slate-400">
            Uses public NVML only. Values are clamped to hardware limits before applying.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={applyPresetUndervolt}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20"
          >
            <Lightning size={14} />
            Efficiency Undervolt Preset
          </button>
          <button
            onClick={toggleReduceOnly}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
              reduceOnly
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : "border-amber-500/40 bg-amber-500/10 text-amber-200"
            }`}
          >
            <ShieldCheck size={14} />
            {reduceOnly ? "Safe Mode: Reduce-Only" : "Safe Mode: Unlocked"}
          </button>
        </div>
      </div>

      {safety?.recovered_from_crash && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
          <Warning size={16} className="mt-0.5 shrink-0" />
          <div>
            The crash sentinel detected an incomplete apply from the previous session and reset
            GPU 0 to driver defaults.
          </div>
        </div>
      )}

      <div className="grid gap-4 rounded-lg border border-[#1F2430] bg-[#12151B] p-5 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300">Power Limit</span>
            <span className="font-mono text-cyan-300 tabular-nums">{powerW} W</span>
          </div>
          <input
            type="range"
            min={Math.floor(gpu.power_min_w)}
            max={Math.ceil(maxAllowedPower)}
            value={Math.min(powerW, Math.ceil(maxAllowedPower))}
            onChange={(e) => setPowerW(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />
          <div className="flex justify-between text-[11px] text-slate-500">
            <span>Min {gpu.power_min_w.toFixed(0)} W</span>
            <span>Default {gpu.power_default_w.toFixed(0)} W</span>
            <span>Allowed max {maxAllowedPower.toFixed(0)} W</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300">Max GPU Clock Cap (optional)</span>
            <span className="font-mono text-slate-400">MHz</span>
          </div>
          <input
            type="number"
            placeholder="Unset (driver boost)"
            value={maxClock}
            onChange={(e) => setMaxClock(e.target.value)}
            className="w-full rounded-md border border-[#283041] bg-[#0B0D10] px-3 py-1.5 font-mono text-sm text-white focus:border-cyan-500 focus:outline-none"
          />
          <p className="text-[11px] text-slate-500">
            Positive core offset + capped clock creates a safe voltage reduction without private NVAPI.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300">Core Clock Offset</span>
            <span className="font-mono text-violet-300 tabular-nums">
              {coreOffset >= 0 ? "+" : ""}
              {coreOffset} MHz
            </span>
          </div>
          <input
            type="range"
            min={-300}
            max={reduceOnly ? 150 : 300}
            step={15}
            value={coreOffset}
            onChange={(e) => setCoreOffset(Number(e.target.value))}
            className="w-full accent-violet-400"
          />
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-300">Memory Clock Offset</span>
            <span className="font-mono text-violet-300 tabular-nums">
              {memOffset >= 0 ? "+" : ""}
              {memOffset} MHz
            </span>
          </div>
          <input
            type="range"
            min={-500}
            max={reduceOnly ? 500 : 1500}
            step={25}
            value={memOffset}
            onChange={(e) => setMemOffset(Number(e.target.value))}
            className="w-full accent-violet-400"
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          disabled={busy}
          onClick={handleApply}
          className="rounded-md bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {busy ? "Applying..." : "Apply to GPU"}
        </button>
        <button
          disabled={busy}
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#283041] bg-[#161A22] px-4 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 disabled:opacity-50"
        >
          <ArrowCounterClockwise size={14} />
          Reset to Defaults
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">
          {error}
        </div>
      )}

      {status && (
        <div className="space-y-1.5 rounded-lg border border-[#1F2430] bg-[#12151B] p-4 text-xs">
          <div className="font-medium text-slate-200">
            {status.elevation_required
              ? "Administrator rights required to write NVML settings."
              : "Apply completed."}
          </div>
          {status.warnings.map((w, i) => (
            <div key={i} className="text-amber-300">
              • {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
