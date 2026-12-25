import { Trash } from "@phosphor-icons/react";
import { useState } from "react";
import { applyProfile, deleteProfile, setAutoSwitch } from "../api";
import type { GpuSnapshot, ProfileStore } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  store: ProfileStore;
  onStoreChange: (store: ProfileStore) => void;
}

export default function ProfilesPage({ gpu, store, onStoreChange }: Props) {
  const [status, setStatus] = useState<string | null>(null);

  const handleToggleAuto = async () => {
    try {
      const next = await setAutoSwitch(!store.auto_switch);
      onStoreChange(next);
    } catch (e) {
      setStatus(String(e));
    }
  };

  const handleApply = async (id: string) => {
    if (!gpu) return;
    try {
      const res = await applyProfile(id, gpu.index);
      setStatus(
        res.elevation_required
          ? "Administrator privileges required to apply profile."
          : `Applied profile '${id}'.`
      );
      onStoreChange({ ...store, active_profile_id: id });
    } catch (e) {
      setStatus(String(e));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const next = await deleteProfile(id);
      onStoreChange(next);
    } catch (e) {
      setStatus(String(e));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">Workload Profiles</h2>
          <p className="text-xs text-slate-400">
            Switch profiles automatically based on running LLM or gaming processes.
          </p>
        </div>
        <button
          onClick={handleToggleAuto}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
            store.auto_switch
              ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-200"
              : "border-[#283041] bg-[#161A22] text-slate-300"
          }`}
        >
          Auto-Switch: {store.auto_switch ? "On" : "Off"}
        </button>
      </div>

      {status && (
        <div className="rounded-lg border border-[#283041] bg-[#12151B] p-3 text-xs text-slate-200">
          {status}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {store.profiles.map((p) => {
          const active = p.id === store.active_profile_id;
          return (
            <div
              key={p.id}
              className={`rounded-lg border p-4 ${
                active
                  ? "border-cyan-500/50 bg-[#141A24]"
                  : "border-[#1F2430] bg-[#12151B]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-white">{p.name}</div>
                  <div className="mt-0.5 text-xs text-slate-400">{p.description}</div>
                </div>
                {!p.is_builtin && (
                  <button
                    onClick={() => handleDelete(p.id)}
                    className="rounded p-1 text-slate-500 hover:bg-red-500/10 hover:text-red-300"
                  >
                    <Trash size={14} />
                  </button>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                <span className="rounded bg-[#0B0D10] px-2 py-0.5 font-mono">
                  {p.tuning.power_limit_w ? `${p.tuning.power_limit_w.toFixed(0)} W` : "Default W"}
                </span>
                {p.watch_processes.map((proc) => (
                  <span
                    key={proc}
                    className="rounded border border-[#283041] bg-[#0B0D10] px-2 py-0.5 font-mono"
                  >
                    {proc}
                  </span>
                ))}
              </div>
              <div className="mt-4">
                <button
                  onClick={() => handleApply(p.id)}
                  className="rounded-md border border-[#283041] bg-[#161A22] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white"
                >
                  {active ? "Active" : "Apply"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
