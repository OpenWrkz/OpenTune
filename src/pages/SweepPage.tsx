import { FloppyDisk, Play } from "@phosphor-icons/react";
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
import { listOllamaModels, runEfficiencySweep, saveProfile } from "../api";
import type { GpuSnapshot, SweepResult } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  onProfilesUpdated: () => void;
}

const isDemoPreview = () =>
  typeof window !== "undefined" &&
  !("__TAURI_INTERNALS__" in window) &&
  new URLSearchParams(window.location.search).get("demo") === "1";

const DEMO_SWEEP_RESULT: SweepResult = {
  model: "llama3.1:8b",
  gpu_name: "NVIDIA GeForce RTX 4060 (Sample UI Preview)",
  baseline_tps: 48.2,
  winner_power_w: 96,
  power_saved_pct: 15.8,
  points: [
    { power_limit_w: 115, avg_power_w: 111.4, decode_tps: 48.2, prefill_tps: 620, ttft_ms: 48, joules_per_token: 2.311, retention_pct: 100.0, is_pareto: true, is_winner: false, applied_warning: null },
    { power_limit_w: 109, avg_power_w: 105.8, decode_tps: 48.0, prefill_tps: 604, ttft_ms: 50, joules_per_token: 2.204, retention_pct: 99.6, is_pareto: true, is_winner: false, applied_warning: null },
    { power_limit_w: 102, avg_power_w: 99.1, decode_tps: 47.6, prefill_tps: 582, ttft_ms: 53, joules_per_token: 2.082, retention_pct: 98.8, is_pareto: true, is_winner: false, applied_warning: null },
    { power_limit_w: 96, avg_power_w: 93.8, decode_tps: 47.0, prefill_tps: 549, ttft_ms: 57, joules_per_token: 1.996, retention_pct: 97.5, is_pareto: true, is_winner: true, applied_warning: null },
    { power_limit_w: 90, avg_power_w: 88.2, decode_tps: 44.6, prefill_tps: 505, ttft_ms: 63, joules_per_token: 1.978, retention_pct: 92.5, is_pareto: true, is_winner: false, applied_warning: null },
  ],
};

export default function SweepPage({ gpu, onProfilesUpdated }: Props) {
  const [endpoint, setEndpoint] = useState("http://127.0.0.1:11434");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState(() => (isDemoPreview() ? "llama3.1:8b" : ""));
  const [steps, setSteps] = useState(5);
  const [retention, setRetention] = useState(97);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<SweepResult | null>(() =>
    isDemoPreview() ? DEMO_SWEEP_RESULT : null
  );
  const [message, setMessage] = useState<string | null>(null);

  const fetchModels = async () => {
    setMessage(null);
    try {
      const list = await listOllamaModels(endpoint);
      setModels(list);
      if (list.length > 0 && !model) setModel(list[0]);
      if (list.length === 0) setMessage("No models returned from Ollama.");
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

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-white">Auto-Efficiency Sweep</h2>
        <p className="text-xs text-slate-400">
          Steps your GPU power limit against a real local Ollama workload and picks the lowest-watt
          point that preserves your decode tokens/sec target.
        </p>
      </div>

      <div className="grid gap-3 rounded-lg border border-[#1F2430] bg-[#12151B] p-4 md:grid-cols-4">
        <div className="md:col-span-2">
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">
            Ollama Endpoint
          </label>
          <div className="mt-1 flex gap-2">
            <input
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              className="flex-1 rounded border border-[#283041] bg-[#0B0D10] px-2.5 py-1.5 font-mono text-xs text-white"
            />
            <button
              onClick={fetchModels}
              className="rounded border border-[#283041] bg-[#161A22] px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50"
            >
              Load Models
            </button>
          </div>
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">Model</label>
          <input
            list="ollama-models"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="llama3.1:8b"
            className="mt-1 w-full rounded border border-[#283041] bg-[#0B0D10] px-2.5 py-1.5 font-mono text-xs text-white"
          />
          <datalist id="ollama-models">
            {models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-[11px] uppercase tracking-wider text-slate-400">
            Min t/s retention ({retention}%)
          </label>
          <input
            type="range"
            min={85}
            max={100}
            value={retention}
            onChange={(e) => setRetention(Number(e.target.value))}
            className="mt-2.5 w-full accent-cyan-400"
          />
        </div>

        <div className="flex items-end gap-3 md:col-span-4">
          <div className="w-32">
            <label className="block text-[11px] uppercase tracking-wider text-slate-400">
              Steps ({steps})
            </label>
            <input
              type="range"
              min={2}
              max={8}
              value={steps}
              onChange={(e) => setSteps(Number(e.target.value))}
              className="mt-1 w-full accent-violet-400"
            />
          </div>
          <button
            disabled={running || !gpu || !model.trim()}
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 rounded-md bg-gradient-to-r from-cyan-500 to-violet-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Play size={14} weight="fill" />
            {running ? "Sweeping..." : "Run Auto-Efficiency Sweep"}
          </button>
          {result?.winner_power_w && (
            <button
              onClick={handleSaveWinner}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
            >
              <FloppyDisk size={14} />
              Save {result.winner_power_w.toFixed(0)} W Winner as LLM Profile
            </button>
          )}
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-[#283041] bg-[#12151B] p-3 text-xs text-slate-200">
          {message}
        </div>
      )}

      {result && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#1F2430] bg-[#12151B] p-4">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-medium uppercase tracking-wider text-slate-400">
                Pareto Chart: Avg Power (W) vs Decode Speed (t/s)
              </span>
              <span className="text-emerald-300">
                Winner: {result.winner_power_w ? `${result.winner_power_w.toFixed(0)} W` : "None"}{" "}
                · Saved {result.power_saved_pct.toFixed(1)}%
              </span>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid stroke="#1F2430" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="avg_power_w"
                    name="Avg Power"
                    unit=" W"
                    domain={["dataMin - 4", "dataMax + 4"]}
                    stroke="#64748B"
                    fontSize={11}
                  />
                  <YAxis
                    type="number"
                    dataKey="decode_tps"
                    name="Decode"
                    unit=" t/s"
                    domain={["dataMin - 2", "dataMax + 2"]}
                    stroke="#64748B"
                    fontSize={11}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0F1218",
                      border: "1px solid #283041",
                      fontSize: "12px",
                    }}
                  />
                  <Scatter
                    name="Sweep Points"
                    data={result.points}
                    fill="#06B6D4"
                    line={{ stroke: "#8B5CF6", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[#1F2430] bg-[#12151B]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1F2430] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Cap</th>
                  <th className="px-4 py-2.5">Avg W</th>
                  <th className="px-4 py-2.5">Decode t/s</th>
                  <th className="px-4 py-2.5">Retention</th>
                  <th className="px-4 py-2.5">J / token</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F2430] font-mono tabular-nums">
                {result.points.map((p) => (
                  <tr key={p.power_limit_w} className={p.is_winner ? "bg-emerald-500/10" : ""}>
                    <td className="px-4 py-2">{p.power_limit_w.toFixed(0)} W</td>
                    <td className="px-4 py-2">{p.avg_power_w.toFixed(1)} W</td>
                    <td className="px-4 py-2">{p.decode_tps.toFixed(2)}</td>
                    <td className="px-4 py-2">{p.retention_pct.toFixed(1)}%</td>
                    <td className="px-4 py-2">{p.joules_per_token.toFixed(3)}</td>
                    <td className="px-4 py-2 font-sans">
                      {p.is_winner ? (
                        <span className="text-emerald-300">Winner</span>
                      ) : p.is_pareto ? (
                        <span className="text-cyan-300">Pareto</span>
                      ) : (
                        <span className="text-slate-500">—</span>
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
