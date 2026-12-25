use crate::nvml_backend::{FanMode, TuningRequest};
use crate::safety::{app_data_dir, atomic_write_json, FanCurve};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use sysinfo::System;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub description: String,
    pub tuning: TuningRequest,
    pub fan_curve: FanCurve,
    pub watch_processes: Vec<String>,
    pub is_builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileStore {
    pub auto_switch: bool,
    pub active_profile_id: String,
    pub profiles: Vec<Profile>,
}

impl Default for ProfileStore {
    fn default() -> Self {
        Self {
            auto_switch: false,
            active_profile_id: "default".to_string(),
            profiles: builtin_profiles(),
        }
    }
}

pub fn builtin_profiles() -> Vec<Profile> {
    vec![
        Profile {
            id: "default".to_string(),
            name: "Stock Default".to_string(),
            description: "Driver default power limit, clocks, and firmware fan curve.".to_string(),
            tuning: TuningRequest {
                gpu_index: 0,
                power_limit_w: None,
                max_gpu_clock_mhz: None,
                core_offset_mhz: 0,
                mem_offset_mhz: 0,
                fan_mode: FanMode::Auto,
            },
            fan_curve: FanCurve::default(),
            watch_processes: vec![],
            is_builtin: true,
        },
        Profile {
            id: "llm-efficiency".to_string(),
            name: "LLM Efficiency".to_string(),
            description: "Lower power draw for memory-bandwidth-bound token decode with minimal t/s loss.".to_string(),
            tuning: TuningRequest {
                gpu_index: 0,
                power_limit_w: None,
                max_gpu_clock_mhz: None,
                core_offset_mhz: 0,
                mem_offset_mhz: 0,
                fan_mode: FanMode::Curve,
            },
            fan_curve: FanCurve::default(),
            watch_processes: vec![
                "ollama.exe".to_string(),
                "ollama_llama_server.exe".to_string(),
                "llama-server.exe".to_string(),
                "lm-studio.exe".to_string(),
            ],
            is_builtin: true,
        },
        Profile {
            id: "gaming-balanced".to_string(),
            name: "Gaming Balanced".to_string(),
            description: "Slight clock cap and responsive fan curve for steady frame times and lower heat.".to_string(),
            tuning: TuningRequest {
                gpu_index: 0,
                power_limit_w: None,
                max_gpu_clock_mhz: None,
                core_offset_mhz: 0,
                mem_offset_mhz: 0,
                fan_mode: FanMode::Curve,
            },
            fan_curve: FanCurve::default(),
            watch_processes: vec![],
            is_builtin: true,
        },
        Profile {
            id: "quiet-idle".to_string(),
            name: "Quiet / Idle".to_string(),
            description: "Conservative clock cap and low fan target for quiet background work.".to_string(),
            tuning: TuningRequest {
                gpu_index: 0,
                power_limit_w: None,
                max_gpu_clock_mhz: Some(1500),
                core_offset_mhz: 0,
                mem_offset_mhz: 0,
                fan_mode: FanMode::Auto,
            },
            fan_curve: FanCurve::default(),
            watch_processes: vec![],
            is_builtin: true,
        },
    ]
}

pub fn profiles_path() -> PathBuf {
    app_data_dir().join("profiles.json")
}

pub fn load_profiles_from(path: &Path) -> ProfileStore {
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn load_profiles() -> ProfileStore {
    load_profiles_from(&profiles_path())
}

pub fn save_profiles_to(path: &Path, store: &ProfileStore) -> Result<(), String> {
    atomic_write_json(path, store)
}

pub fn save_profiles(store: &ProfileStore) -> Result<(), String> {
    save_profiles_to(&profiles_path(), store)
}

pub fn match_profile_for_processes<'a>(
    profiles: &'a [Profile],
    running_process_names: &[String],
) -> Option<&'a Profile> {
    let lower: Vec<String> = running_process_names
        .iter()
        .map(|s| s.to_ascii_lowercase())
        .collect();
    profiles.iter().find(|p| {
        p.watch_processes
            .iter()
            .any(|w| lower.iter().any(|r| r == &w.to_ascii_lowercase()))
    })
}

pub fn match_active_process_profile(profiles: &[Profile]) -> Option<Profile> {
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let names: Vec<String> = sys
        .processes()
        .values()
        .map(|p| p.name().to_string_lossy().to_string())
        .collect();
    match_profile_for_processes(profiles, &names).cloned()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_llm_process_profile() {
        let profiles = builtin_profiles();
        let running = vec!["explorer.exe".to_string(), "llama-server.exe".to_string()];
        let matched = match_profile_for_processes(&profiles, &running).unwrap();
        assert_eq!(matched.id, "llm-efficiency");
    }

    #[test]
    fn round_trips_profile_store() {
        let path = std::env::temp_dir().join(format!("opentune-profiles-{}.json", std::process::id()));
        let store = ProfileStore::default();
        save_profiles_to(&path, &store).unwrap();
        let loaded = load_profiles_from(&path);
        assert_eq!(loaded.profiles.len(), store.profiles.len());
        let _ = fs::remove_file(&path);
    }
}
