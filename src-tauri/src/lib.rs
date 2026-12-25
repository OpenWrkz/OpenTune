pub mod conflicts;
pub mod ipc;
pub mod nvml_backend;
pub mod profiles;
pub mod safety;
pub mod sweep;

use conflicts::{detect_conflicts, ConflictWarning};
use ipc::{apply_tuning as do_apply, is_service_running, reset_gpu as do_reset};
use nvml_backend::{query_gpus, ApplyResult, FanMode, GpuSnapshot, TuningRequest};
use profiles::{load_profiles, save_profiles, Profile, ProfileStore};
use safety::{CrashSentinel, FanCurve, SafetyState};
use std::sync::atomic::{AtomicBool, Ordering};
use sweep::{
    list_models as sweep_list_models, run_efficiency_sweep as do_sweep, SweepEngine, SweepPoint,
    SweepRequest, SweepResult,
};
use tauri::{Emitter, State};

#[derive(Default)]
struct SweepControl {
    running: AtomicBool,
    cancel: AtomicBool,
}

#[derive(Clone, serde::Serialize)]
struct SweepProgress<'a> {
    points: &'a [SweepPoint],
    total: usize,
}

#[tauri::command(async)]
fn get_gpu_snapshots() -> Result<Vec<GpuSnapshot>, String> {
    query_gpus()
}

#[tauri::command(async)]
fn get_service_status() -> bool {
    is_service_running()
}

#[tauri::command(async)]
fn get_conflicts() -> Vec<ConflictWarning> {
    detect_conflicts()
}

#[tauri::command]
fn get_profiles() -> ProfileStore {
    load_profiles()
}

#[tauri::command]
fn save_profile(profile: Profile) -> Result<ProfileStore, String> {
    let mut store = load_profiles();
    if let Some(existing) = store.profiles.iter_mut().find(|p| p.id == profile.id) {
        *existing = profile;
    } else {
        store.profiles.push(profile);
    }
    save_profiles(&store)?;
    Ok(store)
}

#[tauri::command]
fn save_fan_curve(
    profile_id: String,
    fan_curve: FanCurve,
    floor_pct: u32,
    thermal_override_c: u32,
) -> Result<ProfileStore, String> {
    if fan_curve.points.is_empty() {
        return Err("A fan curve needs at least one point.".to_string());
    }
    let mut store = load_profiles();
    let profile = store
        .profiles
        .iter_mut()
        .find(|p| p.id == profile_id)
        .ok_or_else(|| format!("Profile '{profile_id}' not found."))?;
    if profile.id == "default" {
        // Auto-switch falls back to this one, so it has to stay stock.
        return Err("Stock Default always uses the driver's own fan control. Pick another profile.".to_string());
    }
    profile.fan_curve = fan_curve;
    profile.tuning.fan_mode = FanMode::Curve;
    save_profiles(&store)?;

    let sentinel = CrashSentinel::default_location();
    let mut cfg = sentinel.load_config();
    cfg.fan_floor_pct = floor_pct.clamp(0, 60);
    cfg.thermal_override_c = thermal_override_c.clamp(70, 95);
    sentinel.save_config(&cfg)?;
    Ok(store)
}

#[tauri::command]
fn delete_profile(profile_id: String) -> Result<ProfileStore, String> {
    let mut store = load_profiles();
    if let Some(p) = store.profiles.iter().find(|p| p.id == profile_id) {
        if p.is_builtin {
            return Err("Built-in profiles cannot be deleted.".to_string());
        }
    }
    store.profiles.retain(|p| p.id != profile_id);
    if store.active_profile_id == profile_id {
        store.active_profile_id = "default".to_string();
    }
    save_profiles(&store)?;
    Ok(store)
}

#[tauri::command]
fn set_auto_switch(enabled: bool) -> Result<ProfileStore, String> {
    let mut store = load_profiles();
    store.auto_switch = enabled;
    save_profiles(&store)?;
    Ok(store)
}

#[tauri::command(async)]
fn apply_profile(profile_id: String, gpu_index: u32) -> Result<ApplyResult, String> {
    let mut store = load_profiles();
    let profile = store
        .profiles
        .iter()
        .find(|p| p.id == profile_id)
        .cloned()
        .ok_or_else(|| format!("Profile '{profile_id}' not found."))?;
    let mut req = profile.tuning;
    req.gpu_index = gpu_index;

    let res = do_apply(&req, &profile.id)?;
    // Without administrator rights nothing changed, so don't claim it is active.
    if !res.elevation_required {
        store.active_profile_id = profile.id;
        save_profiles(&store)?;
    }
    Ok(res)
}

#[tauri::command(async)]
fn apply_tuning(req: TuningRequest) -> Result<ApplyResult, String> {
    do_apply(&req, "manual")
}

#[tauri::command(async)]
fn reset_gpu(gpu_index: u32) -> Result<ApplyResult, String> {
    do_reset(gpu_index)
}

#[tauri::command(async)]
fn get_safety_state() -> SafetyState {
    let sentinel = CrashSentinel::default_location();
    let unclean = sentinel.check_unclean_recovery();
    if let Some(record) = &unclean {
        let _ = do_reset(record.gpu_index);
    }
    SafetyState {
        config: sentinel.load_config(),
        recovered_from_crash: unclean.is_some(),
        unstable_history: sentinel.load_unstable_history(),
    }
}

#[tauri::command]
fn set_reduce_only(reduce_only: bool) -> Result<SafetyState, String> {
    let sentinel = CrashSentinel::default_location();
    let mut cfg = sentinel.load_config();
    cfg.reduce_only = reduce_only;
    sentinel.save_config(&cfg)?;
    Ok(SafetyState {
        config: cfg,
        recovered_from_crash: false,
        unstable_history: sentinel.load_unstable_history(),
    })
}

#[tauri::command]
async fn list_ollama_models(
    endpoint: String,
    engine: Option<SweepEngine>,
) -> Result<Vec<String>, String> {
    let eng = engine.unwrap_or(SweepEngine::Ollama);
    sweep_list_models(&endpoint, &eng).await
}

#[tauri::command]
async fn run_efficiency_sweep(
    req: SweepRequest,
    app: tauri::AppHandle,
    control: State<'_, SweepControl>,
) -> Result<SweepResult, String> {
    if control.running.swap(true, Ordering::SeqCst) {
        return Err("A sweep is already running.".to_string());
    }
    control.cancel.store(false, Ordering::SeqCst);
    let result = do_sweep(req, &control.cancel, |points, total| {
        let _ = app.emit("sweep-progress", SweepProgress { points, total });
    })
    .await;
    // A sweep always ends at driver defaults.
    let mut store = load_profiles();
    store.active_profile_id = "default".to_string();
    let _ = save_profiles(&store);
    control.running.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn cancel_sweep(control: State<'_, SweepControl>) {
    control.cancel.store(true, Ordering::SeqCst);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(SweepControl::default())
        .invoke_handler(tauri::generate_handler![
            get_gpu_snapshots,
            get_service_status,
            get_conflicts,
            get_profiles,
            save_profile,
            save_fan_curve,
            delete_profile,
            set_auto_switch,
            apply_profile,
            apply_tuning,
            reset_gpu,
            get_safety_state,
            set_reduce_only,
            list_ollama_models,
            run_efficiency_sweep,
            cancel_sweep,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenTune");
}
