import { invoke } from "@tauri-apps/api/core";
import type {
  ApplyResult,
  ConflictWarning,
  GpuSnapshot,
  Profile,
  ProfileStore,
  SafetyState,
  SweepRequest,
  SweepResult,
  TuningRequest,
} from "./types";

const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function getGpuSnapshots(): Promise<GpuSnapshot[]> {
  if (!isTauri()) {
    return [
      {
        index: 0,
        name: "Browser Preview (No NVML)",
        uuid: "preview-0",
        driver_version: "preview",
        power_w: 12.4,
        power_limit_w: 115,
        power_min_w: 90,
        power_default_w: 115,
        power_max_w: 115,
        total_energy_mj: null,
        temp_c: 44,
        gpu_clock_mhz: 210,
        mem_clock_mhz: 405,
        fan_speeds_pct: [30],
        gpu_util_pct: 2,
        mem_util_pct: 4,
        vram_used_mb: 720,
        vram_total_mb: 8188,
        throttle_reasons: [],
      },
    ];
  }
  return invoke<GpuSnapshot[]>("get_gpu_snapshots");
}

export async function getConflicts(): Promise<ConflictWarning[]> {
  if (!isTauri()) return [];
  return invoke<ConflictWarning[]>("get_conflicts");
}

export async function getProfiles(): Promise<ProfileStore> {
  if (!isTauri()) {
    return { auto_switch: false, active_profile_id: "default", profiles: [] };
  }
  return invoke<ProfileStore>("get_profiles");
}

export async function saveProfile(profile: Profile): Promise<ProfileStore> {
  return invoke<ProfileStore>("save_profile", { profile });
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

export async function listOllamaModels(endpoint: string): Promise<string[]> {
  return invoke<string[]>("list_ollama_models", { endpoint });
}

export async function runEfficiencySweep(req: SweepRequest): Promise<SweepResult> {
  return invoke<SweepResult>("run_efficiency_sweep", { req });
}
