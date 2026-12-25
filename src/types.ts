export interface GpuSnapshot {
  index: number;
  name: string;
  uuid: string;
  driver_version: string;
  power_w: number | null;
  power_limit_w: number;
  power_min_w: number;
  power_default_w: number;
  power_max_w: number;
  total_energy_mj: number | null;
  temp_c: number;
  gpu_clock_mhz: number;
  mem_clock_mhz: number;
  fan_speeds_pct: number[];
  gpu_util_pct: number;
  mem_util_pct: number;
  vram_used_mb: number;
  vram_total_mb: number;
  throttle_reasons: string[];
}

export type FanMode =
  | { mode: "auto" }
  | { mode: "curve" }
  | { mode: "manual_pct"; pct: number };

export interface TuningRequest {
  gpu_index: number;
  power_limit_w: number | null;
  max_gpu_clock_mhz: number | null;
  core_offset_mhz: number;
  mem_offset_mhz: number;
  fan_mode: FanMode;
}

export interface ClampedTuning {
  power_limit_mw: number | null;
  max_gpu_clock_mhz: number | null;
  core_offset_mhz: number;
  mem_offset_mhz: number;
  warnings: string[];
}

export interface ApplyResult {
  applied: ClampedTuning;
  warnings: string[];
  elevation_required: boolean;
}

export interface SafetyConfig {
  reduce_only: boolean;
  fan_floor_pct: number;
  thermal_override_c: number;
}

export interface UnstableRecord {
  gpu_index: number;
  label: string;
  started_at: string;
  recovered_at: string;
}

export interface SafetyState {
  config: SafetyConfig;
  recovered_from_crash: boolean;
  unstable_history: UnstableRecord[];
}

export interface FanCurvePoint {
  temp_c: number;
  fan_pct: number;
}

export interface FanCurve {
  points: FanCurvePoint[];
  hysteresis_c: number;
}

export interface Profile {
  id: string;
  name: string;
  description: string;
  tuning: TuningRequest;
  fan_curve: FanCurve;
  watch_processes: string[];
  is_builtin: boolean;
}

export interface ProfileStore {
  auto_switch: boolean;
  active_profile_id: string;
  profiles: Profile[];
}

export interface ConflictWarning {
  process_name: string;
  tool_name: string;
  advice: string;
}

export type SweepEngine = "ollama" | "openai";

export interface SweepRequest {
  gpu_index: number;
  engine: SweepEngine;
  ollama_endpoint: string;
  model: string;
  steps: number;
  min_retention_pct: number;
}

export interface SweepPoint {
  power_limit_w: number;
  avg_power_w: number;
  decode_tps: number;
  prefill_tps: number;
  ttft_ms: number;
  joules_per_token: number;
  retention_pct: number;
  is_pareto: boolean;
  is_winner: boolean;
  applied_warning: string | null;
}

export interface SweepResult {
  model: string;
  gpu_name: string;
  baseline_tps: number;
  winner_power_w: number | null;
  power_saved_pct: number;
  points: SweepPoint[];
}

export interface SweepProgress {
  points: SweepPoint[];
  total: number;
}

export type TabId = "telemetry" | "tuning" | "fans" | "sweep" | "profiles";
