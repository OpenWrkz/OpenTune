import { FloppyDisk, Play, Stop } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useState } from "react";
import { listModels, saveProfile } from "../api";
import SweepChart from "../components/SweepChart";
import { EASE, EmptyState, Notice, PageHeader, Slider } from "../components/ui";
import type { GpuSnapshot, ProfileStore, SweepEngine } from "../types";
import { DEFAULT_ENDPOINT, type useSweep } from "../useSweep";

interface Props {
  gpu: GpuSnapshot | null;
  store: ProfileStore;
  sweep: ReturnType<typeof useSweep>;
  onStoreChange: (store: ProfileStore) => void;
}

export default function SweepPage({ gpu, store, sweep, onStoreChange }: Props) {
  const { state, form, edit, run, cancel, setNotice } = sweep;
  const { running, cancelling, progress, result, notice } = state;
  const { engine, endpoint, models, model, steps, retention } = form;
  const [saved, setSaved] = useState<number | null>(null);

  const changeEngine = (next: SweepEngine) => {
    edit({
      engine: next,
      endpoint: endpoint === DEFAULT_ENDPOINT[engine] ? DEFAULT_ENDPOINT[next] : endpoint,
      models: [],
      model: "",
    });
  };

  const loadModels = async () => {
    setNotice(null);
    try {
      const list = await listModels(endpoint, engine);
      edit({ models: list });
      if (list.length === 0) setNotice({ kind: "warn", text: "The server is running, but it has no models yet." });
      else if (!list.includes(model)) edit({ model: list[0] });
    } catch (e) {
      setNotice({ kind: "error", text: String(e) });
    }
  };

  const start = () => {
    if (!gpu || !model.trim()) return;
    setSaved(null);
    void run({
      gpu_index: gpu.index,
      engine,
      ollama_endpoint: endpoint,
      model: model.trim(),
      steps,
      min_retention_pct: retention,
    });
  };

  const saveWinner = async () => {
    const profile = store.profiles.find((p) => p.id === "llm-efficiency");
    if (!result?.winner_power_w || !gpu || !profile) return;
    try {
      // Only the power cap is new. The profile keeps its own fan curve.
      onStoreChange(
        await saveProfile({
          ...profile,
          description: `Best cap measured for ${result.model}: ${result.winner_power_w.toFixed(0)} W, using ${result.power_saved_pct.toFixed(1)}% less power.`,
          tuning: { ...profile.tuning, gpu_index: gpu.index, power_limit_w: result.winner_power_w },
        })
      );
      setSaved(result.winner_power_w);
    } catch (e) {
      setNotice({ kind: "error", text: String(e) });
    }
  };

  const points = result?.points ?? progress?.points ?? [];
  const total = progress?.total ?? steps;
  const winner = result?.points.find((p) => p.is_winner);

  return (
    <div className="space-y-8">
      <PageHeader
        title="auto-efficiency"
        action={
          running ? (
            <button type="button" onClick={cancel} disabled={cancelling} className="ed-btn-secondary">
              <Stop size={13} weight="fill" />
              {cancelling ? "Stopping after this step" : "Cancel"}
            </button>
          ) : (
            <motion.button whileTap={{ scale: 0.96 }} disabled={!gpu || !model.trim()} onClick={start} className="ed-btn-primary">
              <Play size={13} weight="fill" />
              Run sweep
            </motion.button>
          )
        }
      >
        Runs your own model at lower and lower power, then finds the cap that keeps its speed.
      </PageHeader>

      <fieldset disabled={running} className="grid gap-x-5 gap-y-5 disabled:opacity-55 md:grid-cols-12">
        <Field label="Server" className="md:col-span-3">
          <select value={engine} onChange={(e) => changeEngine(e.target.value as SweepEngine)} className="ed-input w-full">
            <option value="ollama">Ollama</option>
            <option value="openai">LM Studio / OpenAI API</option>
          </select>
        </Field>
        <Field label="Address" className="md:col-span-5">
          <span className="flex gap-2">
            <input value={endpoint} onChange={(e) => edit({ endpoint: e.target.value })} spellCheck={false} className="ed-input font-mono-data min-w-0 flex-1" />
            <button type="button" onClick={loadModels} className="ed-btn-secondary shrink-0">
              Find models
            </button>
          </span>
        </Field>
        <Field label="Model" className="md:col-span-4">
          {models.length > 0 ? (
            <select value={model} onChange={(e) => edit({ model: e.target.value })} className="ed-input font-mono-data w-full">
              {models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          ) : (
            <input value={model} onChange={(e) => edit({ model: e.target.value })} placeholder="llama3.1:8b" spellCheck={false} className="ed-input font-mono-data w-full" />
          )}
        </Field>
        <Field label="Power steps" value={String(steps)} className="md:col-span-6">
          <Slider label="Power steps" min={2} max={8} value={steps} onChange={(v) => edit({ steps: v })} disabled={running} />
        </Field>
        <Field label="Speed to keep" value={`${retention}%`} className="md:col-span-6">
          <Slider label="Speed to keep" min={85} max={100} value={retention} onChange={(v) => edit({ retention: v })} disabled={running} />
        </Field>
      </fieldset>

      <Notice kind={notice?.kind ?? "ok"}>{notice?.text}</Notice>

      {(running || points.length > 0) && (
        <section className="space-y-6 border-t pt-8" style={{ borderColor: "var(--ed-grid)" }}>
          {running && (
            <div>
              <div className="flex justify-between text-sm font-medium">
                <span>{points.length < total ? `Measuring step ${points.length + 1} of ${total}` : "Finishing"}</span>
                <span style={{ color: "var(--ed-sub)" }}>Each step takes as long as one reply</span>
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full" style={{ backgroundColor: "var(--ed-surface-border)" }}>
                <motion.div
                  className="h-full origin-left rounded-full"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: Math.min(1, (points.length + 0.35) / total) }}
                  transition={{ duration: 0.8, ease: EASE }}
                  style={{ backgroundColor: "var(--ed-accent)" }}
                />
              </div>
            </div>
          )}

          {result && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="flex flex-wrap items-end justify-between gap-6"
            >
              {winner ? (
                <div>
                  <div className="font-display text-6xl font-bold">{winner.power_limit_w.toFixed(0)} W</div>
                  <p className="mt-2 text-sm" style={{ color: "var(--ed-sub)" }}>
                    {result.power_saved_pct.toFixed(1)}% less power for {winner.retention_pct.toFixed(1)}% of the speed
                  </p>
                </div>
              ) : (
                <p className="text-sm">No cap kept {retention}% of the speed. Try a lower target.</p>
              )}
              {winner && (
                <motion.button whileTap={{ scale: 0.96 }} onClick={saveWinner} disabled={saved !== null} className="ed-btn-primary">
                  <FloppyDisk size={14} />
                  {saved !== null ? "Saved to LLM Efficiency" : "Save to LLM Efficiency"}
                </motion.button>
              )}
            </motion.div>
          )}

          {points.length > 0 && (
            <>
              <SweepChart points={points} retention={retention} />
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs" style={{ borderColor: "var(--ed-line)", color: "var(--ed-sub)" }}>
                      {["Power cap", "Average power", "Tokens / s", "Speed kept", "Joules / token"].map((h) => (
                        <th key={h} className="py-2.5 pr-4 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="font-mono-data">
                    {points.map((p) => (
                      <motion.tr
                        key={p.power_limit_w}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.3 }}
                        className="border-b"
                        style={{ borderColor: "var(--ed-grid)", color: p.is_winner ? "var(--ed-ok)" : undefined }}
                      >
                        <td className="py-3 pr-4 font-bold">{p.power_limit_w.toFixed(0)} W</td>
                        <td className="py-3 pr-4">{p.avg_power_w.toFixed(1)} W</td>
                        <td className="py-3 pr-4">{p.decode_tps.toFixed(1)}</td>
                        <td className="py-3 pr-4">{result ? `${p.retention_pct.toFixed(1)}%` : "—"}</td>
                        <td className="py-3 pr-4">{p.joules_per_token.toFixed(2)}</td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {!running && points.length === 0 && (
        <div className="border-t" style={{ borderColor: "var(--ed-grid)" }}>
          <EmptyState title="Less heat, same speed">
            Start Ollama or LM Studio, choose Find models, then run a sweep. Close games and other GPU apps
            first so they don't skew the numbers. Your GPU goes back to its defaults when the sweep ends.
          </EmptyState>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, className, children }: { label: string; value?: string; className: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 flex justify-between text-xs font-medium" style={{ color: "var(--ed-sub)" }}>
        {label}
        {value && <span className="font-mono-data" style={{ color: "var(--ed-text)" }}>{value}</span>}
      </span>
      {children}
    </label>
  );
}
