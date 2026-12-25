import { Moon, Sun } from "@phosphor-icons/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import {
  getConflicts,
  getGpuSnapshots,
  getProfiles,
  getSafetyState,
  getServiceStatus,
} from "./api";
import FansPage from "./pages/FansPage";
import ProfilesPage from "./pages/ProfilesPage";
import SweepPage from "./pages/SweepPage";
import TelemetryPage, { HISTORY, type TelemetrySample } from "./pages/TelemetryPage";
import TuningPage from "./pages/TuningPage";
import type {
  ConflictWarning,
  GpuSnapshot,
  ProfileStore,
  SafetyState,
  TabId,
} from "./types";
import { EASE, Notice } from "./components/ui";
import { useSweep } from "./useSweep";

const NAV: { id: TabId; label: string }[] = [
  { id: "telemetry", label: "telemetry" },
  { id: "tuning", label: "tuning" },
  { id: "fans", label: "fan curve" },
  { id: "sweep", label: "auto-efficiency" },
  { id: "profiles", label: "profiles" },
];

function getInitialTheme(): "dark" | "light" {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

export default function App() {
  const [tab, setTab] = useState<TabId>("telemetry");
  const [theme, setTheme] = useState<"dark" | "light">(getInitialTheme);
  const [gpus, setGpus] = useState<GpuSnapshot[]>([]);
  const [gpuError, setGpuError] = useState<string | null>(null);
  const [selectedGpu, setSelectedGpu] = useState(0);
  const [history, setHistory] = useState<TelemetrySample[]>([]);
  const [conflicts, setConflicts] = useState<ConflictWarning[]>([]);
  const [safety, setSafety] = useState<SafetyState | null>(null);
  const [serviceConnected, setServiceConnected] = useState(false);
  const [profileStore, setProfileStore] = useState<ProfileStore>({
    auto_switch: false,
    active_profile_id: "default",
    profiles: [],
  });

  const refreshProfiles = useCallback(() => {
    getProfiles().then(setProfileStore).catch(() => {});
  }, []);
  const sweep = useSweep(refreshProfiles);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("opentune-theme", next);
    } catch {
      // Ignore storage errors in restricted webviews.
    }
  };

  useEffect(() => {
    getConflicts().then(setConflicts).catch(() => {});
    getSafetyState().then(setSafety).catch(() => {});
    // The service can start or stop, and switch profiles, while the app is open.
    const checkService = () => {
      getServiceStatus().then(setServiceConnected).catch(() => setServiceConnected(false));
      refreshProfiles();
    };
    checkService();
    const id = window.setInterval(checkService, 5000);
    return () => window.clearInterval(id);
  }, [refreshProfiles]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const list = await getGpuSnapshots();
        if (!active) return;
        setGpus(list);
        setGpuError(list.length ? null : "no GPUs reported");
        const current = list.find((g) => g.index === selectedGpu) ?? list[0];
        if (current) {
          const now = new Date();
          const label = now.toTimeString().slice(0, 8);
          setHistory((prev) => [
            ...prev.slice(1 - HISTORY),
            {
              time: label,
              power_w: current.power_w,
              temp_c: current.temp_c,
              gpu_util_pct: current.gpu_util_pct,
            },
          ]);
        }
      } catch (e) {
        if (!active) return;
        setGpus([]);
        setGpuError(String(e));
      }
    };
    setHistory([]);
    poll();
    const id = window.setInterval(poll, 1500);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [selectedGpu]);

  const gpu = gpus.find((g) => g.index === selectedGpu) ?? gpus[0] ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen" style={{ backgroundColor: "var(--ed-bg)", color: "var(--ed-text)" }}>
        <header className="fixed inset-x-0 top-5 z-50 flex justify-center px-4">
          <div className="ed-header-pill flex max-w-full items-center gap-4 rounded-full px-4 py-1.5 sm:gap-6 sm:px-5">
            <button
              type="button"
              onClick={() => setTab("telemetry")}
              className="shrink-0 cursor-pointer whitespace-nowrap pr-1"
            >
              <span className="font-display text-sm font-bold lowercase" style={{ color: "var(--ed-text)" }}>
                opentune
              </span>
            </button>

            <nav aria-label="Primary navigation" className="flex items-center gap-0.5 overflow-x-auto">
              {NAV.map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setTab(item.id)}
                    className={`relative cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold lowercase transition-colors ${
                      active ? "ed-nav-active" : ""
                    }`}
                    style={{
                      color: active ? "var(--ed-text)" : "var(--ed-sub)",
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="opentune-nav-pill"
                        transition={{ duration: 0.28, ease: EASE }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          backgroundColor: "var(--ed-chip)",
                          border: "1px solid var(--ed-surface-border)",
                        }}
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                    {item.id === "sweep" && sweep.state.running && (
                      <span className="ed-live-dot relative z-10 ml-1.5 inline-block align-middle" aria-label="running" />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-2 border-l pl-3" style={{ borderColor: "var(--ed-grid)" }}>
              <select
                aria-label="Active GPU"
                value={selectedGpu}
                onChange={(e) => setSelectedGpu(Number(e.target.value))}
                className="max-w-[130px] cursor-pointer rounded-full border bg-transparent px-2.5 py-1 text-[11px] font-medium focus:outline-none"
                style={{
                  borderColor: "var(--ed-surface-border)",
                  color: "var(--ed-sub)",
                  backgroundColor: "var(--ed-surface)",
                }}
              >
                {gpus.length === 0 ? (
                  <option value={0}>no gpu</option>
                ) : (
                  gpus.map((g) => (
                    <option key={g.index} value={g.index} title={g.name}>
                      gpu {g.index}
                    </option>
                  ))
                )}
              </select>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                onClick={toggleTheme}
                aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
                className="ed-btn-ghost !p-1.5"
              >
                {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              </motion.button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1120px] px-6 pb-16 pt-24">
          {conflicts.length > 0 && (
            <div className="mb-8">
              <Notice kind="warn">
                {conflicts.map((c) => c.tool_name).join(" and ")} {conflicts.length > 1 ? "are" : "is"} also
                running. {conflicts[0].advice}
              </Notice>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              {tab === "telemetry" && (
                <TelemetryPage gpu={gpu} error={gpuError} history={history} />
              )}
              {tab === "tuning" && (
                <TuningPage gpu={gpu} safety={safety} onSafetyChange={setSafety} />
              )}
              {tab === "fans" && (
                <FansPage
                  gpu={gpu}
                  store={profileStore}
                  safety={safety}
                  serviceConnected={serviceConnected}
                  onStoreChange={setProfileStore}
                  onSafetyChange={setSafety}
                />
              )}
              {tab === "sweep" && (
                <SweepPage gpu={gpu} store={profileStore} sweep={sweep} onStoreChange={setProfileStore} />
              )}
              {tab === "profiles" && (
                <ProfilesPage
                  gpu={gpu}
                  store={profileStore}
                  serviceConnected={serviceConnected}
                  onStoreChange={setProfileStore}
                />
              )}
            </motion.div>
          </AnimatePresence>

          <footer
            className="mt-14 flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-[11px]"
            style={{ borderColor: "var(--ed-grid)", color: "var(--ed-faint)" }}
          >
            <span>
              {profileStore.profiles.find((p) => p.id === profileStore.active_profile_id)?.name ?? "No profile"} is
              active
            </span>
            <span>{serviceConnected ? "Background service is running" : "Background service is off"}</span>
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}
