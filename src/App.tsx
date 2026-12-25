import { Moon, Sun, Warning } from "@phosphor-icons/react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useEffect, useState } from "react";
import {
  getConflicts,
  getDemoStep,
  getGpuSnapshots,
  getProfiles,
  getSafetyState,
  getServiceStatus,
} from "./api";
import FansPage from "./pages/FansPage";
import ProfilesPage from "./pages/ProfilesPage";
import SweepPage from "./pages/SweepPage";
import TelemetryPage, { type TelemetrySample } from "./pages/TelemetryPage";
import TuningPage from "./pages/TuningPage";
import type {
  ConflictWarning,
  GpuSnapshot,
  ProfileStore,
  SafetyState,
  TabId,
} from "./types";

const NAV: { id: TabId; label: string }[] = [
  { id: "telemetry", label: "telemetry" },
  { id: "tuning", label: "tuning" },
  { id: "fans", label: "fan curve" },
  { id: "sweep", label: "auto-efficiency" },
  { id: "profiles", label: "profiles" },
];

const VALID_TABS: TabId[] = NAV.map((n) => n.id);
const EASE_EDITORIAL = [0.16, 1, 0.3, 1] as const;

function getInitialTab(): TabId {
  const step = getDemoStep();
  if (step !== null) {
    if (step === 1 || step >= 8) return "telemetry";
    if (step >= 2 && step <= 6) return "sweep";
    if (step === 7) return "profiles";
  }
  if (typeof window === "undefined") return "telemetry";
  const raw = new URLSearchParams(window.location.search).get("tab");
  return VALID_TABS.includes(raw as TabId) ? (raw as TabId) : "telemetry";
}

function getInitialTheme(): "dark" | "light" {
  if (typeof document === "undefined") return "dark";
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

function getInitialHistory(): TelemetrySample[] {
  const step = getDemoStep();
  if (step === null) return [];
  if (step >= 8) {
    // Shows power & temp dropping cleanly after applying 96 W LLM Efficiency profile.
    const powers = [112, 113, 111, 112, 110, 108, 98, 95, 94, 93.8, 94.1, 93.6, 93.9, 93.8, 93.7, 93.8];
    const temps = [68, 68, 69, 68, 68, 67, 65, 63, 62, 61, 61, 61, 61, 61, 61, 61];
    return powers.map((power_w, i) => ({
      time: `22:04:${String(i * 3).padStart(2, "0")}`,
      power_w,
      temp_c: temps[i],
      gpu_util_pct: 94,
    }));
  }
  const powers = [58, 72, 92, 108, 112, 113, 111, 112.4, 112.1, 112.8, 111.9, 112.4, 112.2, 112.6, 112.0, 112.4];
  const temps = [50, 54, 59, 64, 66, 67, 68, 68, 68, 68, 68, 68, 68, 68, 68, 68];
  return powers.map((power_w, i) => ({
    time: `22:02:${String(i * 3).padStart(2, "0")}`,
    power_w,
    temp_c: temps[i],
    gpu_util_pct: i < 2 ? 40 : 94,
  }));
}

export default function App() {
  const [tab, setTab] = useState<TabId>(getInitialTab);
  const [theme, setTheme] = useState<"dark" | "light">(getInitialTheme);
  const [gpus, setGpus] = useState<GpuSnapshot[]>([]);
  const [selectedGpu, setSelectedGpu] = useState(0);
  const [history, setHistory] = useState<TelemetrySample[]>(getInitialHistory);
  const [conflicts, setConflicts] = useState<ConflictWarning[]>([]);
  const [safety, setSafety] = useState<SafetyState | null>(null);
  const [serviceConnected, setServiceConnected] = useState(false);
  const [profileStore, setProfileStore] = useState<ProfileStore>({
    auto_switch: false,
    active_profile_id: "default",
    profiles: [],
  });

  const refreshProfiles = () => {
    getProfiles().then(setProfileStore).catch(() => {});
  };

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
    getServiceStatus().then(setServiceConnected).catch(() => {});
    refreshProfiles();
  }, []);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const list = await getGpuSnapshots();
        if (!active) return;
        setGpus(list);
        const current = list.find((g) => g.index === selectedGpu) ?? list[0];
        if (current && current.power_w !== null) {
          const now = new Date();
          const label = now.toTimeString().slice(0, 8);
          setHistory((prev) => [
            ...prev.slice(-59),
            {
              time: label,
              power_w: current.power_w ?? 0,
              temp_c: current.temp_c,
              gpu_util_pct: current.gpu_util_pct,
            },
          ]);
        }
      } catch {
        // Keep UI usable when NVML is unavailable in preview.
      }
    };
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
        {/* Centered Floating Frosted-Glass Pill Header (wordmark only, no logo) */}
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
                        transition={{ duration: 0.28, ease: EASE_EDITORIAL }}
                        className="absolute inset-0 rounded-full"
                        style={{
                          backgroundColor: "var(--ed-chip)",
                          border: "1px solid var(--ed-surface-border)",
                        }}
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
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
                    <option key={g.index} value={g.index}>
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

        {/* Main Editorial Canvas */}
        <main className="mx-auto w-full max-w-[1120px] px-6 pb-16 pt-24">
          {conflicts.length > 0 && (
            <div
              className="mb-8 flex items-start gap-2.5 border-b pb-4 text-xs"
              style={{ borderColor: "var(--ed-grid)", color: "var(--ed-warn)" }}
            >
              <Warning size={15} className="mt-0.5 shrink-0" />
              <span>
                <strong className="font-semibold">Competing tuner detected:</strong>{" "}
                {conflicts.map((c) => c.tool_name).join(", ")}. {conflicts[0].advice}
              </span>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_EDITORIAL }}
            >
              {tab === "telemetry" && (
                <TelemetryPage gpu={gpu} history={history} theme={theme} />
              )}
              {tab === "tuning" && (
                <TuningPage gpu={gpu} safety={safety} onSafetyChange={setSafety} />
              )}
              {tab === "fans" && (
                <FansPage gpu={gpu} theme={theme} onSaved={refreshProfiles} />
              )}
              {tab === "sweep" && (
                <SweepPage gpu={gpu} theme={theme} onProfilesUpdated={refreshProfiles} />
              )}
              {tab === "profiles" && (
                <ProfilesPage gpu={gpu} store={profileStore} onStoreChange={setProfileStore} />
              )}
            </motion.div>
          </AnimatePresence>

          <footer
            className="mt-14 flex flex-wrap items-center justify-between gap-2 border-t pt-5 text-[11px]"
            style={{ borderColor: "var(--ed-grid)", color: "var(--ed-faint)" }}
          >
            <span>opentune v0.1.0 · public nvml only · zero kernel drivers</span>
            <span className="font-mono-data">
              service: {serviceConnected ? "connected" : "direct nvml"} · profile:{" "}
              {profileStore.active_profile_id}
            </span>
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}
