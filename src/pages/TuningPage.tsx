import { ArrowCounterClockwise, Lightning } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ADMIN_NEEDED, applyTuning, resetGpu, setReduceOnly } from "../api";
import { EmptyState, Notice, PageHeader, Slider, Switch, type NoticeKind } from "../components/ui";
import type { ApplyResult, GpuSnapshot, SafetyState } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  safety: SafetyState | null;
  onSafetyChange: (next: SafetyState) => void;
}

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} MHz`;
const MIN_CLOCK = 300;
const MAX_CLOCK = 3500;

export default function TuningPage({ gpu, safety, onSafetyChange }: Props) {
  const [powerW, setPowerW] = useState(0);
  const [maxClock, setMaxClock] = useState("");
  const [coreOffset, setCoreOffset] = useState(0);
  const [memOffset, setMemOffset] = useState(0);
  const [notice, setNotice] = useState<{ kind: NoticeKind; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (gpu) setPowerW(Math.round(gpu.power_limit_w));
  }, [gpu?.index]);

  if (!gpu) {
    return <EmptyState title="Nothing to tune yet">OpenTune hasn't found an NVIDIA GPU. The telemetry tab shows why.</EmptyState>;
  }

  const reduceOnly = safety?.config.reduce_only ?? true;
  const minPower = Math.ceil(gpu.power_min_w);
  const maxPower = Math.floor(reduceOnly ? Math.min(gpu.power_default_w, gpu.power_max_w) : gpu.power_max_w);
  const maxCore = reduceOnly ? 150 : 300;
  const maxMem = reduceOnly ? 500 : 1500;
  const canChangePower = maxPower > minPower;

  // Values set while unlocked must follow the tighter limits when they return.
  const power = Math.min(maxPower, Math.max(minPower, powerW));
  const core = Math.min(maxCore, coreOffset);
  const mem = Math.min(maxMem, memOffset);
  const clock = maxClock.trim() === "" ? null : Number(maxClock);
  const clockError =
    clock !== null && !(Number.isInteger(clock) && clock >= MIN_CLOCK && clock <= MAX_CLOCK)
      ? `Enter a whole number from ${MIN_CLOCK} to ${MAX_CLOCK}, or leave it empty.`
      : null;

  const report = (res: ApplyResult, done: string) => {
    if (res.elevation_required) setNotice({ kind: "warn", text: ADMIN_NEEDED });
    else if (res.warnings.length) setNotice({ kind: "warn", text: `${done} ${res.warnings.join(" ")}` });
    else setNotice({ kind: "ok", text: done });
  };

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setNotice({ kind: "error", text: String(e) });
    } finally {
      setBusy(false);
    }
  };

  const apply = () =>
    attempt(async () =>
      report(
        await applyTuning({
          gpu_index: gpu.index,
          power_limit_w: canChangePower ? power : null,
          max_gpu_clock_mhz: clock,
          core_offset_mhz: core,
          mem_offset_mhz: mem,
          fan_mode: { mode: "auto" },
        }),
        "Applied to your GPU."
      )
    );

  const reset = () =>
    attempt(async () => {
      const res = await resetGpu(gpu.index);
      setPowerW(Math.round(gpu.power_default_w));
      setMaxClock("");
      setCoreOffset(0);
      setMemOffset(0);
      report(res, "Back to your GPU's defaults.");
    });

  const undervolt = () => {
    setPowerW(Math.round(gpu.power_default_w * 0.85));
    setCoreOffset(120);
    setMaxClock("2400");
    setNotice(null);
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="tuning"
        action={
          <span className="flex items-center gap-3 text-sm font-medium">
            Reduce-only
            <Switch
              label="Reduce-only"
              tone="var(--ed-ok)"
              on={reduceOnly}
              onChange={(on) => attempt(async () => onSafetyChange(await setReduceOnly(on)))}
            />
          </span>
        }
      >
        {reduceOnly
          ? "Reduce-only is on: your GPU can use less power than stock, never more."
          : "Reduce-only is off: higher power and clocks are allowed, up to the driver's own limits."}
      </PageHeader>

      {safety?.recovered_from_crash && (
        <Notice kind="warn">
          OpenTune didn't finish applying settings last time, so it put your GPU back to its defaults.
        </Notice>
      )}
      <Notice kind={notice?.kind ?? "ok"}>{notice?.text}</Notice>

      <div>
        <Row
          title="Power limit"
          text={
            canChangePower
              ? `${minPower} to ${maxPower} W. Stock is ${gpu.power_default_w.toFixed(0)} W.`
              : "This card's power limit can't be changed."
          }
          value={`${power} W`}
        >
          <Slider label="Power limit" min={minPower} max={maxPower} value={power} onChange={setPowerW} disabled={!canChangePower} />
        </Row>
        <Row title="Core offset" text="More speed at the same voltage. Too much can crash the driver." value={signed(core)}>
          <Slider label="Core offset" min={-300} max={maxCore} step={15} value={core} onChange={setCoreOffset} />
        </Row>
        <Row title="Memory offset" text="Can speed up local AI models, which wait on memory." value={signed(mem)}>
          <Slider label="Memory offset" min={-500} max={maxMem} step={25} value={mem} onChange={setMemOffset} />
        </Row>
        <Row
          title="Highest core clock"
          text={clockError ?? "With a positive core offset, a cap here lowers voltage and heat."}
          error={!!clockError}
          value={clock === null ? "Auto" : clockError ? "—" : `${clock} MHz`}
        >
          <input
            inputMode="numeric"
            aria-label="Highest core clock in megahertz"
            aria-invalid={!!clockError}
            placeholder="No cap"
            value={maxClock}
            onChange={(e) => setMaxClock(e.target.value)}
            className="ed-input font-mono-data w-full"
          />
        </Row>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <motion.button whileTap={{ scale: 0.96 }} disabled={busy || !!clockError} onClick={apply} className="ed-btn-primary">
          {busy ? "Applying" : "Apply to GPU"}
        </motion.button>
        <motion.button whileTap={{ scale: 0.96 }} disabled={busy} onClick={reset} className="ed-btn-secondary">
          <ArrowCounterClockwise size={14} />
          Back to defaults
        </motion.button>
        <button type="button" onClick={undervolt} className="ed-btn-ghost">
          <Lightning size={14} />
          Fill in a mild undervolt
        </button>
      </div>
    </div>
  );
}

function Row({ title, text, value, error, children }: { title: string; text: string; value: string; error?: boolean; children: React.ReactNode }) {
  return (
    <div className="grid items-center gap-x-8 gap-y-3 border-b py-6 md:grid-cols-[5fr_5fr_2fr]" style={{ borderColor: "var(--ed-grid)" }}>
      <div>
        <div className="font-semibold">{title}</div>
        <div className="mt-1 text-xs leading-relaxed" style={{ color: error ? "var(--ed-danger)" : "var(--ed-sub)" }}>
          {text}
        </div>
      </div>
      {children}
      <div className="font-display text-2xl font-bold tabular-nums md:text-right">{value}</div>
    </div>
  );
}
