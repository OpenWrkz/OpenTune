import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  ApplyResult,
  ConflictWarning,
  FanCurve,
  GpuSnapshot,
  Profile,
  ProfileStore,
  SafetyState,
  SweepEngine,
  SweepProgress,
  SweepRequest,
  SweepResult,
  TuningRequest,
} from "./types";

export const getGpuSnapshots = () => invoke<GpuSnapshot[]>("get_gpu_snapshots");
export const getServiceStatus = () => invoke<boolean>("get_service_status");
export const getConflicts = () => invoke<ConflictWarning[]>("get_conflicts");

export const getProfiles = () => invoke<ProfileStore>("get_profiles");
export const saveProfile = (profile: Profile) => invoke<ProfileStore>("save_profile", { profile });
export const deleteProfile = (profileId: string) =>
  invoke<ProfileStore>("delete_profile", { profileId });
export const setAutoSwitch = (enabled: boolean) =>
  invoke<ProfileStore>("set_auto_switch", { enabled });
export const applyProfile = (profileId: string, gpuIndex: number) =>
  invoke<ApplyResult>("apply_profile", { profileId, gpuIndex });
export const saveFanCurve = (
  profileId: string,
  fanCurve: FanCurve,
  floorPct: number,
  thermalOverrideC: number
) => invoke<ProfileStore>("save_fan_curve", { profileId, fanCurve, floorPct, thermalOverrideC });

export const applyTuning = (req: TuningRequest) => invoke<ApplyResult>("apply_tuning", { req });
export const resetGpu = (gpuIndex: number) => invoke<ApplyResult>("reset_gpu", { gpuIndex });

export const getSafetyState = () => invoke<SafetyState>("get_safety_state");
export const setReduceOnly = (reduceOnly: boolean) =>
  invoke<SafetyState>("set_reduce_only", { reduceOnly });

export const listModels = (endpoint: string, engine: SweepEngine) =>
  invoke<string[]>("list_ollama_models", { endpoint, engine });
export const runEfficiencySweep = (req: SweepRequest) =>
  invoke<SweepResult>("run_efficiency_sweep", { req });
export const cancelSweep = () => invoke<void>("cancel_sweep");
export const onSweepProgress = (handler: (progress: SweepProgress) => void) =>
  listen<SweepProgress>("sweep-progress", (event) => handler(event.payload));

export const ADMIN_NEEDED =
  "Nothing changed: this needs administrator rights. Run OpenTune as administrator, or install the background service.";
