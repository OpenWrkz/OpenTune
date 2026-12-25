import { CheckCircle, Trash } from "@phosphor-icons/react";
import { motion } from "framer-motion";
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
    <div className="space-y-8">
      <div className="ed-section-header">
        <div>
          <h1 className="font-display text-3xl font-bold lowercase sm:text-4xl">profiles</h1>
          <p className="mt-1.5 text-xs" style={{ color: "var(--ed-sub)" }}>
            Switch tuning profiles automatically when matching LLM or gaming processes run.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={store.auto_switch}
          onClick={handleToggleAuto}
          className="ed-btn-secondary gap-2.5"
        >
          <span>Auto-switch</span>
          <span
            className="relative inline-flex h-4 w-7 items-center rounded-full transition-colors"
            style={{
              backgroundColor: store.auto_switch ? "var(--ed-accent)" : "var(--ed-surface-border)",
            }}
          >
            <motion.span
              layout
              transition={{ type: "spring", stiffness: 500, damping: 34 }}
              className="h-3 w-3 rounded-full"
              style={{
                backgroundColor: "var(--ed-bg)",
                marginLeft: store.auto_switch ? "14px" : "2px",
              }}
            />
          </span>
        </button>
      </div>

      {status && (
        <div className="text-xs" style={{ color: "var(--ed-sub)" }}>
          {status}
        </div>
      )}

      {/* #experience-style horizontal profile rows */}
      <div className="divide-y border-b" style={{ borderColor: "var(--ed-grid)" }}>
        {store.profiles.map((p, idx) => {
          const active = p.id === store.active_profile_id;
          return (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.035, duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
              className="grid grid-cols-1 items-center gap-4 py-6 transition-colors hover:bg-[var(--ed-hover)] md:grid-cols-12 md:px-2"
              style={{ borderColor: "var(--ed-grid)" }}
            >
              <div className="md:col-span-5">
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold lowercase">{p.name}</span>
                  {active && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{ backgroundColor: "var(--ed-ok-soft)", color: "var(--ed-ok)" }}
                    >
                      <CheckCircle size={12} weight="fill" />
                      Active
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--ed-sub)" }}>
                  {p.description}
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5 md:col-span-5">
                <span
                  className="font-mono-data rounded-full px-2.5 py-0.5 text-[11px]"
                  style={{ backgroundColor: "var(--ed-chip)", color: "var(--ed-text)" }}
                >
                  {p.tuning.power_limit_w ? `${p.tuning.power_limit_w.toFixed(0)} W` : "default W"}
                </span>
                {p.tuning.max_gpu_clock_mhz && (
                  <span
                    className="font-mono-data rounded-full px-2.5 py-0.5 text-[11px]"
                    style={{ backgroundColor: "var(--ed-chip)", color: "var(--ed-sub)" }}
                  >
                    ≤ {p.tuning.max_gpu_clock_mhz} MHz
                  </span>
                )}
                {p.watch_processes.map((proc) => (
                  <span
                    key={proc}
                    className="font-mono-data rounded-full border px-2.5 py-0.5 text-[11px]"
                    style={{ borderColor: "var(--ed-surface-border)", color: "var(--ed-sub)" }}
                  >
                    {proc}
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2 md:col-span-2 md:justify-end">
                {!p.is_builtin && (
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => handleDelete(p.id)}
                    className="ed-btn-ghost !p-1.5"
                  >
                    <Trash size={14} />
                  </button>
                )}
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  onClick={() => handleApply(p.id)}
                  className={active ? "ed-btn-secondary" : "ed-btn-primary"}
                >
                  {active ? "Reapply" : "Apply"}
                </motion.button>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
