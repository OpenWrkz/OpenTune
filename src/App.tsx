import {
  ChartScatter,
  Fan,
  Pulse,
  SlidersHorizontal,
  Stack,
  Warning,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { getConflicts, getGpuSnapshots, getProfiles, getSafetyState } from "./api";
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

const NAV: { id: TabId; label: string; icon: typeof Pulse }[] = [
  { id: "telemetry", label: "Telemetry", icon: Pulse },
  { id: "tuning", label: "Tuning", icon: SlidersHorizontal },
  { id: "fans", label: "Fan Curve", icon: Fan },
  { id: "sweep", label: "Auto-Efficiency", icon: ChartScatter },
  { id: "profiles", label: "Profiles", icon: Stack },
];

const VALID_TABS: TabId[] = ["telemetry", "tuning", "fans", "sweep", "profiles"];

function getInitialTab(): TabId {
  if (typeof window === "undefined") return "telemetry";
  const raw = new URLSearchParams(window.location.search).get("tab");
  return VALID_TABS.includes(raw as TabId) ? (raw as TabId) : "telemetry";
}

function getInitialHistory(): TelemetrySample[] {
  if (typeof window === "undefined" || "__TAURI_INTERNALS__" in window) return [];
  if (new URLSearchParams(window.location.search).get("demo") !== "1") return [];
  const powers = [48, 52, 68, 86, 95, 98, 94, 96, 93, 95, 97, 94, 92, 95, 96, 94, 93, 95, 94, 94.2];
  const temps = [46, 47, 50, 54, 57, 59, 60, 61, 61, 62, 62, 61, 61, 61, 62, 61, 61, 61, 61, 61];
  return powers.map((power_w, i) => ({
    time: `21:50:${String(i * 2).padStart(2, "0")}`,
    power_w,
    temp_c: temps[i],
    gpu_util_pct: i < 2 ? 25 : 92,
  }));
}

export default function App() {
  const [tab, setTab] = useState<TabId>(getInitialTab);
  const [gpus, setGpus] = useState<GpuSnapshot[]>([]);
  const [selectedGpu, setSelectedGpu] = useState(0);
  const [history, setHistory] = useState<TelemetrySample[]>(getInitialHistory);
  const [conflicts, setConflicts] = useState<ConflictWarning[]>([]);
  const [safety, setSafety] = useState<SafetyState | null>(null);
  const [profileStore, setProfileStore] = useState<ProfileStore>({
    auto_switch: false,
    active_profile_id: "default",
    profiles: [],
  });

  const refreshProfiles = () => {
    getProfiles().then(setProfileStore).catch(() => {});
  };

  useEffect(() => {
    getConflicts().then(setConflicts).catch(() => {});
    getSafetyState().then(setSafety).catch(() => {});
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
        if (current) {
          const now = new Date();
          const label = now.toTimeString().slice(0, 8);
          setHistory((prev) => [
            ...prev.slice(-59),
            {
              time: label,
              power_w: current.power_w,
              temp_c: current.temp_c,
              gpu_util_pct: current.gpu_util_pct,
            },
          ]);
        }
      } catch {
        // Keep UI usable if NVML is unavailable in dev preview.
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
    <div className="flex min-h-screen bg-[#0B0D10] text-[#E6E9EF]">
      <aside className="flex w-60 shrink-0 flex-col border-r border-[#1F2430] bg-[#0E1116] p-4">
        <div className="flex items-center gap-2.5 px-1 pb-5">
          <img src="/opentune-logo.png" alt="OpenTune" className="h-8 w-8 object-contain" />
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">OpenTune</div>
            <div className="text-[11px] text-slate-500">v0.1.0 · NVML</div>
          </div>
        </div>

        <nav className="space-y-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-xs font-medium transition ${
                  isActive
                    ? "bg-[#171C25] text-white"
                    : "text-slate-400 hover:bg-[#131720] hover:text-slate-200"
                }`}
              >
                <Icon size={16} className={isActive ? "text-cyan-400" : ""} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 border-t border-[#1F2430] pt-4 text-xs">
          <label className="block text-[10px] uppercase tracking-wider text-slate-500">
            Active GPU
          </label>
          <select
            value={selectedGpu}
            onChange={(e) => setSelectedGpu(Number(e.target.value))}
            className="w-full rounded border border-[#283041] bg-[#0B0D10] px-2 py-1.5 text-xs text-slate-200"
          >
            {gpus.length === 0 ? (
              <option value={0}>No GPU detected</option>
            ) : (
              gpus.map((g) => (
                <option key={g.index} value={g.index}>
                  #{g.index} {g.name}
                </option>
              ))
            )}
          </select>
          <div className="text-[11px] text-slate-500">
            Profile: <span className="text-slate-300">{profileStore.active_profile_id}</span>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">
        {conflicts.length > 0 && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <Warning size={16} className="mt-0.5 shrink-0" />
            <div>
              <strong>Competing tuner detected:</strong>{" "}
              {conflicts.map((c) => c.tool_name).join(", ")}. {conflicts[0].advice}
            </div>
          </div>
        )}

        {tab === "telemetry" && <TelemetryPage gpu={gpu} history={history} />}
        {tab === "tuning" && (
          <TuningPage gpu={gpu} safety={safety} onSafetyChange={setSafety} />
        )}
        {tab === "fans" && <FansPage gpu={gpu} />}
        {tab === "sweep" && <SweepPage gpu={gpu} onProfilesUpdated={refreshProfiles} />}
        {tab === "profiles" && (
          <ProfilesPage gpu={gpu} store={profileStore} onStoreChange={setProfileStore} />
        )}
      </main>
    </div>
  );
}
