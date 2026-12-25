import { invoke } from "@tauri-apps/api/core";
import type {
  ApplyResult,
  ConflictWarning,
  FanCurve,
  GpuSnapshot,
  Profile,
  ProfileStore,
  SafetyState,
  SweepEngine,
  SweepRequest,
  SweepResult,
  TuningRequest,
} from "./types";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function getDemoStep(): number | null {
  if (isTauri() || typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get("demo") !== "1") return null;
  const raw = Number(params.get("step"));
  return Number.isFinite(raw) && raw >= 1 ? raw : 1;
}

export async function getGpuSnapshots(): Promise<GpuSnapshot[]> {
  if (!isTauri()) {
    const step = getDemoStep();
    const afterTune = step !== null && step >= 8;
    return [
      {
        index: 0,
        name: step !== null ? "NVIDIA GeForce RTX 4060 (Preview)" : "Browser Preview (No NVML)",
        uuid: "preview-0",
        driver_version: step !== null ? "621.47" : "preview",
        power_w: afterTune ? 93.8 : step !== null ? 112.4 : null,
        power_limit_w: afterTune ? 96 : 115,
        power_min_w: 90,
        power_default_w: 115,
        power_max_w: 115,
        total_energy_mj: null,
        temp_c: afterTune ? 61 : step !== null ? 68 : 50,
        gpu_clock_mhz: afterTune ? 2310 : step !== null ? 2460 : 210,
        mem_clock_mhz: 8501,
        fan_speeds_pct: [afterTune ? 48 : 62],
        gpu_util_pct: 94,
        mem_util_pct: 79,
        vram_used_mb: 5840,
        vram_total_mb: 8188,
        throttle_reasons: afterTune ? [] : step !== null ? ["SW_POWER_CAP"] : [],
      },
    ];
  }
  return invoke<GpuSnapshot[]>("get_gpu_snapshots");
}

export async function getServiceStatus(): Promise<boolean> {
  if (!isTauri()) return getDemoStep() !== null;
  return invoke<boolean>("get_service_status");
}

export async function getConflicts(): Promise<ConflictWarning[]> {
  if (!isTauri()) return [];
  return invoke<ConflictWarning[]>("get_conflicts");
}

export async function getProfiles(): Promise<ProfileStore> {
  if (!isTauri()) {
    const step = getDemoStep();
    if (step !== null) {
      return {
        auto_switch: step >= 7,
        active_profile_id: step >= 7 ? "llm-efficiency" : "default",
        profiles: [
          {
            id: "default",
            name: "Stock Default",
            description: "Driver default power limit, clocks, and firmware fan curve.",
            tuning: { gpu_index: 0, power_limit_w: null, max_gpu_clock_mhz: null, core_offset_mhz: 0, mem_offset_mhz: 0, fan_mode: { mode: "auto" } },
            fan_curve: { points: [], hysteresis_c: 3 },
            watch_processes: [],
            is_builtin: true,
          },
          {
            id: "llm-efficiency",
            name: "LLM Efficiency",
            description:
              step >= 7
                ? "Measured winner for llama3.1:8b (96 W cap, saved 15.8%)."
                : "Lower power draw for memory-bandwidth-bound token decode with minimal t/s loss.",
            tuning: { gpu_index: 0, power_limit_w: 96, max_gpu_clock_mhz: 2350, core_offset_mhz: 105, mem_offset_mhz: 0, fan_mode: { mode: "curve" } },
            fan_curve: { points: [], hysteresis_c: 3 },
            watch_processes: ["ollama.exe", "ollama_llama_server.exe", "llama-server.exe", "lm-studio.exe"],
            is_builtin: true,
          },
          {
            id: "gaming-balanced",
            name: "Gaming Balanced",
            description: "Slight clock cap and responsive fan curve for steady frame times and lower heat.",
            tuning: { gpu_index: 0, power_limit_w: 108, max_gpu_clock_mhz: null, core_offset_mhz: 0, mem_offset_mhz: 0, fan_mode: { mode: "curve" } },
            fan_curve: { points: [], hysteresis_c: 3 },
            watch_processes: [],
            is_builtin: true,
          },
          {
            id: "quiet-idle",
            name: "Quiet / Idle",
            description: "Conservative clock cap and low fan target for quiet background work.",
            tuning: { gpu_index: 0, power_limit_w: 90, max_gpu_clock_mhz: 1500, core_offset_mhz: 0, mem_offset_mhz: 0, fan_mode: { mode: "auto" } },
            fan_curve: { points: [], hysteresis_c: 3 },
            watch_processes: [],
            is_builtin: true,
          },
        ],
      };
    }
    return { auto_switch: false, active_profile_id: "default", profiles: [] };
  }
  return invoke<ProfileStore>("get_profiles");
}

export async function saveProfile(profile: Profile): Promise<ProfileStore> {
  return invoke<ProfileStore>("save_profile", { profile });
}

export async function saveFanCurve(
  fanCurve: FanCurve,
  floorPct: number,
  thermalOverrideC: number
): Promise<ProfileStore> {
  return invoke<ProfileStore>("save_fan_curve", { fanCurve, floorPct, thermalOverrideC });
}

export async function deleteProfile(profileId: string): Promise<ProfileStore> {
  return invoke<ProfileStore>("delete_profile", { profileId });
}

export async function setAutoSwitch(enabled: boolean): Promise<ProfileStore> {
  return invoke<ProfileStore>("set_auto_switch", { enabled });
}

export async function applyProfile(profileId: string, gpuIndex: number): Promise<ApplyResult> {
  return invoke<ApplyResult>("apply_profile", { profileId, gpuIndex });
}

export async function applyTuning(req: TuningRequest): Promise<ApplyResult> {
  return invoke<ApplyResult>("apply_tuning", { req });
}

export async function resetGpu(gpuIndex: number): Promise<ApplyResult> {
  return invoke<ApplyResult>("reset_gpu", { gpuIndex });
}

export async function getSafetyState(): Promise<SafetyState> {
  if (!isTauri()) {
    return {
      config: { reduce_only: true, fan_floor_pct: 30, thermal_override_c: 85 },
      recovered_from_crash: false,
      unstable_history: [],
    };
  }
  return invoke<SafetyState>("get_safety_state");
}

export async function setReduceOnly(reduceOnly: boolean): Promise<SafetyState> {
  return invoke<SafetyState>("set_reduce_only", { reduceOnly });
}

export async function listOllamaModels(
  endpoint: string,
  engine: SweepEngine = "ollama"
): Promise<string[]> {
  return invoke<string[]>("list_ollama_models", { endpoint, engine });
}

export async function runEfficiencySweep(req: SweepRequest): Promise<SweepResult> {
  return invoke<SweepResult>("run_efficiency_sweep", { req });
}
