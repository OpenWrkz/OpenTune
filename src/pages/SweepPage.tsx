import { CheckCircle, FloppyDisk, Play } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDemoStep, listOllamaModels, runEfficiencySweep, saveProfile } from "../api";
import type { GpuSnapshot, SweepEngine, SweepPoint, SweepResult } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  theme: "dark" | "light";
  onProfilesUpdated: () => void;
}

const ALL_DEMO_POINTS: SweepPoint[] = [
  { power_limit_w: 115, avg_power_w: 111.4, decode_tps: 48.2, prefill_tps: 620, ttft_ms: 48, joules_per_token: 2.311, retention_pct: 100.0, is_pareto: true, is_winner: false, applied_warning: null },
  { power_limit_w: 109, avg_power_w: 105.8, decode_tps: 48.0, prefill_tps: 604, ttft_ms: 50, joules_per_token: 2.204, retention_pct: 99.6, is_pareto: true, is_winner: false, applied_warning: null },
  { power_limit_w: 102, avg_power_w: 99.1, decode_tps: 47.6, prefill_tps: 582, ttft_ms: 53, joules_per_token: 2.082, retention_pct: 98.8, is_pareto: true, is_winner: false, applied_warning: null },
  { power_limit_w: 96, avg_power_w: 93.8, decode_tps: 47.0, prefill_tps: 549, ttft_ms: 57, joules_per_token: 1.996, retention_pct: 97.5, is_pareto: true, is_winner: true, applied_warning: null },
  { power_limit_w: 90, avg_power_w: 88.2, decode_tps: 44.6, prefill_tps: 505, ttft_ms: 63, joules_per_token: 1.978, retention_pct: 92.5, is_pareto: true, is_winner: false, applied_warning: null },
];

function getInitialDemoSweep(): SweepResult | null {
  const step = getDemoStep();
  if (step === null || step < 2) return null;
  const count = step === 2 ? 2 : step === 3 ? 3 : step === 4 ? 4 : 5;
  const done = step >= 5;
  return {
    model: "llama3.1:8b",
    gpu_name: "NVIDIA GeForce RTX 4060 (Preview)",
    baseline_tps: 48.2,
    winner_power_w: done ? 96 : null,
    power_saved_pct: done ? 15.8 : 0,
    points: ALL_DEMO_POINTS.slice(0, count).map((p) => ({
      ...p,
      is_winner: done && p.is_winner,
    })),
  };
}

export default function SweepPage({ gpu, theme, onProfilesUpdated }: Props) {
  const demoStep = getDemoStep();
  const [engine, setEngine] = useState<SweepEngine>("ollama");
  const [endpoint, setEndpoint] = useState("http://127.0.0.1:11434");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState(() => (demoStep !== null ? "llama3.1:8b" : ""));
  const [steps, setSteps] = useState(5);
  const [retention, setRetention] = useState(97);
  const [running, setRunning] = useState(() => demoStep !== null && demoStep >= 2 && demoStep <= 4);
  const [result, setResult] = useState<SweepResult | null>(getInitialDemoSweep);
  const [message, setMessage] = useState<string | null>(() =>
    demoStep === 6 ? "Saved 96 W cap to LLM Efficiency profile." : null
  );

  const handleEngineChange = (next: SweepEngine) => {
    setEngine(next);
    if (next === "openai" && endpoint === "http://127.0.0.1:11434") {
      setEndpoint("http://127.0.0.1:1234");
    } else if (next === "ollama" && endpoint === "http://127.0.0.1:1234") {
      setEndpoint("http://127.0.0.1:11434");
    }
  };

  const fetchModels = async () => {
    setMessage(null);
    try {
      const list = await listOllamaModels(endpoint, engine);
      setModels(list);
      if (list.length > 0 && !model) setModel(list[0]);
      if (list.length === 0) setMessage("No models returned from endpoint.");
    } catch (e) {
      setMessage(String(e));
    }
  };

  const handleRun = async () => {
    if (!gpu || !model.trim()) return;
    setRunning(true);
    setMessage(null);
    try {
      const res = await runEfficiencySweep({
        gpu_index: gpu.index,
        engine,
        ollama_endpoint: endpoint,
        model: model.trim(),
        steps,
        min_retention_pct: retention,
      });
      setResult(res);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setRunning(false);
    }
  };

  const handleSaveWinner = async () => {
    if (!result?.winner_power_w || !gpu) return;
    try {
      await saveProfile({
        id: "llm-efficiency",
        name: "LLM Efficiency",
        description: `Measured winner for ${result.model} (${result.winner_power_w.toFixed(0)} W cap, saved ${result.power_saved_pct.toFixed(1)}%).`,
        tuning: {
          gpu_index: gpu.index,
          power_limit_w: result.winner_power_w,
          max_gpu_clock_mhz: null,
          core_offset_mhz: 0,
          mem_offset_mhz: 0,
          fan_mode: { mode: "curve" },
        },
        fan_curve: {
          points: [
            { temp_c: 35, fan_pct: 30 },
            { temp_c: 55, fan_pct: 45 },
            { temp_c: 70, fan_pct: 68 },
            { temp_c: 80, fan_pct: 88 },
            { temp_c: 85, fan_pct: 100 },
          ],
          hysteresis_c: 3,
        },
        watch_processes: ["ollama.exe", "ollama_llama_server.exe", "llama-server.exe", "lm-studio.exe"],
        is_builtin: true,
      });
      onProfilesUpdated();
      setMessage(`Saved ${result.winner_power_w.toFixed(0)} W cap to LLM Efficiency profile.`);
    } catch (e) {
      setMessage(String(e));
    }
  };

  const accent = theme === "dark" ? "#7aa2ff" : "#2a6df4";
  const muted = theme === "dark" ? "#84858a" : "#6e7074";
  const grid = theme === "dark" ? "#232427" : "#e3e3e6";

  return (
    <div className="space-y-8">
      <div className="ed-section-header">
        <div>
          <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">
            auto-efficiency
          </h1>
          <p className="mt-1.5 text-xs" style={{ color: "var(--ed-sub)" }}>
            Steps GPU power limit against a real Ollama or OpenAI-compatible local LLM and picks
            the lowest-watt point that keeps your decode tokens/sec target.
          </p>
        </div>
      </div>

      {/* Inline editorial controls */}
      <div
        className="grid gap-4 border-b pb-6 md:grid-cols-12"
        style={{ borderColor: "var(--ed-grid)" }}
      >
        <div className="md:col-span-2">
          <label className="block text-[11px] font-medium" style={{ color: "var(--ed-sub)" }}>
            Engine
          </label>
          <select
            aria-label="Inference engine"
            value={engine}
            onChange={(e) => handleEngineChange(e.target.value as SweepEngine)}
            className="ed-input mt-1.5 w-full"
          >
            <option value="ollama">Ollama</option>
            <option value="openai">OpenAI / LM Studio</option>
          </select>
        </div>

        <div className="md:col-span-4">
          <label className="block text-[11px] font-medium" style={{ color: "var(--ed-sub)" }}>
            Endpoint
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              className="ed-input font-mono-data flex-1"
            />
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={fetchModels}
              className="ed-btn-secondary shrink-0"
            >
              Load
            </motion.button>
          </div>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-medium" style={{ color: "var(--ed-sub)" }}>
            Model
          </label>
          <input
            list="ollama-models"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="llama3.1:8b"
            className="ed-input font-mono-data mt-1.5 w-full"
          />
          <datalist id="ollama-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>

        <div className="md:col-span-2">
          <div className="flex justify-between text-[11px]" style={{ color: "var(--ed-sub)" }}>
            <span>Steps</span>
            <span className="font-mono-data">{steps}</span>
          </div>
          <input
            type="range"
            aria-label="Sweep steps"
            min={2}
            max={8}
            value={steps}
            onChange={(e) => setSteps(Number(e.target.value))}
            className="ed-slider mt-3.5"
          />
        </div>

        <div className="md:col-span-2">
          <div className="flex justify-between text-[11px]" style={{ color: "var(--ed-sub)" }}>
            <span>Min t/s</span>
            <span className="font-mono-data">{retention}%</span>
          </div>
          <input
            type="range"
            aria-label="Minimum decode tokens per second retention"
            min={85}
            max={100}
            value={retention}
            onChange={(e) => setRetention(Number(e.target.value))}
            className="ed-slider mt-3.5"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1 md:col-span-12">
          <motion.button
            whileTap={{ scale: 0.96 }}
            disabled={running || !gpu || !model.trim()}
            onClick={handleRun}
            className="ed-btn-primary"
          >
            <Play size={13} weight="fill" />
            {running ? "Sweeping..." : "Run Auto-Efficiency Sweep"}
          </motion.button>
          {result?.winner_power_w && (
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={handleSaveWinner}
              className="ed-btn-secondary"
            >
              <FloppyDisk size={14} style={{ color: "var(--ed-ok)" }} />
              Save {result.winner_power_w.toFixed(0)} W Winner as LLM Profile
            </motion.button>
          )}
        </div>
      </div>

      {message && (
        <div
          className="inline-flex items-center gap-1.5 text-xs font-medium"
          style={{ color: "var(--ed-ok)" }}
        >
          <CheckCircle size={14} weight="fill" />
          <span>{message}</span>
        </div>
      )}

      {result && (
        <div className="space-y-8">
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold lowercase">
                pareto frontier · watts vs decode speed
              </h2>
              <span
                className="font-mono-data text-xs font-medium"
                style={{ color: result.winner_power_w ? "var(--ed-ok)" : "var(--ed-sub)" }}
              >
                {result.winner_power_w
                  ? `winner: ${result.winner_power_w.toFixed(0)} W · saved ${result.power_saved_pct.toFixed(1)}%`
                  : `measuring step ${result.points.length} of ${steps}...`}
              </span>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 28, left: 10, bottom: 0 }}>
                  <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    type="number"
                    dataKey="avg_power_w"
                    name="Avg Power"
                    unit=" W"
                    domain={[84, 116]}
                    stroke={muted}
                    tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
                    axisLine={{ stroke: grid }}
                    tickLine={false}
                  />
                  <YAxis
                    type="number"
                    dataKey="decode_tps"
                    name="Decode"
                    unit=" t/s"
                    width={68}
                    domain={[43, 50]}
                    stroke={muted}
                    tick={{ fontSize: 11, fontFamily: "Space Mono, monospace" }}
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
                  <Scatter
                    name="Sweep Points"
                    data={result.points}
                    fill={accent}
                    line={{ stroke: accent, strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </section>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  className="border-b text-[11px] font-medium lowercase"
                  style={{ borderColor: "var(--ed-line)", color: "var(--ed-sub)" }}
                >
                  <th className="py-2.5 pr-4">cap</th>
                  <th className="px-4 py-2.5">avg power</th>
                  <th className="px-4 py-2.5">decode t/s</th>
                  <th className="px-4 py-2.5">retention</th>
                  <th className="px-4 py-2.5">j / token</th>
                  <th className="py-2.5 pl-4 text-right">status</th>
                </tr>
              </thead>
              <tbody className="font-mono-data divide-y" style={{ borderColor: "var(--ed-grid)" }}>
                {result.points.map((p) => (
                  <tr
                    key={p.power_limit_w}
                    className="transition-colors hover:bg-[var(--ed-hover)]"
                    style={{
                      borderColor: "var(--ed-grid)",
                      backgroundColor: p.is_winner ? "var(--ed-ok-soft)" : undefined,
                    }}
                  >
                    <td className="py-3 pr-4 font-semibold">{p.power_limit_w.toFixed(0)} W</td>
                    <td className="px-4 py-3">{p.avg_power_w.toFixed(1)} W</td>
                    <td className="px-4 py-3">{p.decode_tps.toFixed(2)}</td>
                    <td className="px-4 py-3">{p.retention_pct.toFixed(1)}%</td>
                    <td className="px-4 py-3">{p.joules_per_token.toFixed(3)}</td>
                    <td className="py-3 pl-4 text-right font-sans">
                      {p.is_winner ? (
                        <span
                          className="inline-flex items-center gap-1 font-semibold"
                          style={{ color: "var(--ed-ok)" }}
                        >
                          <CheckCircle size={13} weight="fill" />
                          Winner
                        </span>
                      ) : p.is_pareto ? (
                        <span style={{ color: "var(--ed-accent)" }}>Pareto</span>
                      ) : (
                        <span style={{ color: "var(--ed-faint)" }}>—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
