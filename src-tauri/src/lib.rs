pub mod conflicts;
pub mod ipc;
pub mod nvml_backend;
pub mod profiles;
pub mod safety;
pub mod sweep;

use conflicts::{detect_conflicts, ConflictWarning};
use nvml_backend::{apply_tuning as nvml_apply_tuning, query_gpus, reset_gpu as nvml_reset_gpu, ApplyResult, GpuSnapshot, TuningRequest};
use profiles::{load_profiles, save_profiles, Profile, ProfileStore};
use safety::{CrashSentinel, SafetyState};
use sweep::{list_ollama_models as ollama_models, run_efficiency_sweep as do_sweep, SweepRequest, SweepResult};

#[tauri::command]
fn get_gpu_snapshots() -> Result<Vec<GpuSnapshot>, String> {
    query_gpus()
}

#[tauri::command]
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

#[tauri::command]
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

    let sentinel = CrashSentinel::default_location();
    let safety_cfg = sentinel.load_config();
    sentinel.mark_pending(gpu_index, &profile.id)?;
    let res = nvml_apply_tuning(&req, &safety_cfg);
    if res.is_ok() {
        let _ = sentinel.confirm_stable();
        store.active_profile_id = profile.id;
        let _ = save_profiles(&store);
    }
    res
}

#[tauri::command]
fn apply_tuning(req: TuningRequest) -> Result<ApplyResult, String> {
    let sentinel = CrashSentinel::default_location();
    let safety_cfg = sentinel.load_config();
    sentinel.mark_pending(req.gpu_index, "manual")?;
    let res = nvml_apply_tuning(&req, &safety_cfg);
    if res.is_ok() {
        let _ = sentinel.confirm_stable();
    }
    res
}

#[tauri::command]
fn reset_gpu(gpu_index: u32) -> Result<ApplyResult, String> {
    let sentinel = CrashSentinel::default_location();
    let res = nvml_reset_gpu(gpu_index);
    let _ = sentinel.confirm_stable();
    res
}

#[tauri::command]
fn get_safety_state() -> SafetyState {
    let sentinel = CrashSentinel::default_location();
    let recovered = sentinel.check_unclean_recovery().is_some();
    if recovered {
        let _ = nvml_reset_gpu(0);
    }
    SafetyState {
        config: sentinel.load_config(),
        recovered_from_crash: recovered,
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
async fn list_ollama_models(endpoint: String) -> Result<Vec<String>, String> {
    ollama_models(&endpoint).await
}

#[tauri::command]
async fn run_efficiency_sweep(req: SweepRequest) -> Result<SweepResult, String> {
    let sentinel = CrashSentinel::default_location();
    let safety_cfg = sentinel.load_config();
    do_sweep(req, &safety_cfg).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_gpu_snapshots,
            get_conflicts,
            get_profiles,
            save_profile,
            delete_profile,
            set_auto_switch,
            apply_profile,
            apply_tuning,
            reset_gpu,
            get_safety_state,
            set_reduce_only,
            list_ollama_models,
            run_efficiency_sweep,
        ])
        .run(tauri::generate_context!())
        .expect("error while running OpenTune");
}
