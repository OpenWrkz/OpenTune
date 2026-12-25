import { Trash } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useState } from "react";
import { ADMIN_NEEDED, applyProfile, deleteProfile, setAutoSwitch } from "../api";
import { EASE, Notice, PageHeader, Switch, type NoticeKind } from "../components/ui";
import type { GpuSnapshot, Profile, ProfileStore } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  store: ProfileStore;
  serviceConnected: boolean;
  onStoreChange: (store: ProfileStore) => void;
}

const FAN = { auto: "Driver fans", curve: "Fan curve", manual_pct: "Fixed fans" };

function facts(p: Profile) {
  const { tuning } = p;
  return [
    tuning.power_limit_w ? `${tuning.power_limit_w.toFixed(0)} W cap` : "Stock power",
    tuning.max_gpu_clock_mhz ? `Up to ${tuning.max_gpu_clock_mhz} MHz` : null,
    FAN[tuning.fan_mode.mode],
  ].filter(Boolean);
}

export default function ProfilesPage({ gpu, store, serviceConnected, onStoreChange }: Props) {
  const [notice, setNotice] = useState<{ kind: NoticeKind; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const attempt = async (id: string, action: () => Promise<void>) => {
    setBusy(id);
    try {
      await action();
    } catch (e) {
      setNotice({ kind: "error", text: String(e) });
    } finally {
      setBusy(null);
    }
  };

  const apply = (p: Profile) =>
    attempt(p.id, async () => {
      if (!gpu) return;
      const res = await applyProfile(p.id, gpu.index);
      if (res.elevation_required) {
        setNotice({ kind: "warn", text: ADMIN_NEEDED });
        return;
      }
      onStoreChange({ ...store, active_profile_id: p.id });
      setNotice(
        res.warnings.length
          ? { kind: "warn", text: `Applied ${p.name}. ${res.warnings.join(" ")}` }
          : { kind: "ok", text: `Applied ${p.name}.` }
      );
    });

  return (
    <div className="space-y-6">
      <PageHeader
        title="profiles"
        action={
          <span className="flex items-center gap-3 text-sm font-medium">
            Auto-switch
            <Switch
              label="Auto-switch"
              on={store.auto_switch}
              onChange={(on) => attempt("auto", async () => onStoreChange(await setAutoSwitch(on)))}
            />
          </span>
        }
      >
        Auto-switch applies a profile when one of its apps is running, and Stock Default when none is.
      </PageHeader>

      <Notice kind={notice?.kind ?? "ok"}>{notice?.text}</Notice>
      {store.auto_switch && !serviceConnected && !notice && (
        <Notice kind="warn">
          Auto-switch runs in the background service, which isn't running. In a terminal opened as
          administrator, run <span className="font-mono-data">opentune-service.exe --install</span>, then{" "}
          <span className="font-mono-data">sc.exe start OpenTuneService</span>.
        </Notice>
      )}

      <ul>
        {store.profiles.map((p, i) => {
          const active = p.id === store.active_profile_id;
          return (
            <motion.li
              key={p.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04, duration: 0.3, ease: EASE }}
              className="relative grid items-center gap-x-8 gap-y-3 border-b py-6 pl-6 md:grid-cols-[1fr_auto]"
              style={{ borderColor: "var(--ed-grid)" }}
            >
              {active && (
                <motion.span
                  layoutId="active-profile"
                  transition={{ duration: 0.36, ease: EASE }}
                  className="absolute left-1 top-[31px] h-2 w-2 rounded-full"
                  style={{ backgroundColor: "var(--ed-ok)" }}
                />
              )}
              <div>
                <h2 className="font-display text-lg font-bold">
                  {p.name}
                  {active && <span className="sr-only"> (active)</span>}
                </h2>
                <p className="mt-1 max-w-[64ch] text-sm leading-relaxed" style={{ color: "var(--ed-sub)" }}>
                  {p.description}
                </p>
                <p className="font-mono-data mt-2 text-xs" style={{ color: "var(--ed-faint)" }}>
                  {facts(p).join("  /  ")}
                  {p.watch_processes.length > 0 && `  /  with ${p.watch_processes.map((w) => w.replace(/\.exe$/i, "")).join(", ")}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!p.is_builtin && (
                  <button
                    type="button"
                    aria-label={`Delete ${p.name}`}
                    onClick={() => attempt(p.id, async () => onStoreChange(await deleteProfile(p.id)))}
                    className="ed-btn-ghost !p-2"
                  >
                    <Trash size={15} />
                  </button>
                )}
                <motion.button
                  whileTap={{ scale: 0.96 }}
                  disabled={busy !== null || !gpu}
                  onClick={() => apply(p)}
                  className={active ? "ed-btn-secondary" : "ed-btn-primary"}
                >
                  {active ? "Apply again" : "Apply"}
                </motion.button>
              </div>
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
