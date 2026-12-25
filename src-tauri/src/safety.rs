use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SafetyConfig {
    pub reduce_only: bool,
    pub fan_floor_pct: u32,
    pub thermal_override_c: u32,
}

impl Default for SafetyConfig {
    fn default() -> Self {
        Self {
            reduce_only: true,
            fan_floor_pct: 30,
            thermal_override_c: 85,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct FanCurvePoint {
    pub temp_c: u32,
    pub fan_pct: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FanCurve {
    pub points: Vec<FanCurvePoint>,
    pub hysteresis_c: u32,
}

impl Default for FanCurve {
    fn default() -> Self {
        Self {
            points: vec![
                FanCurvePoint { temp_c: 35, fan_pct: 30 },
                FanCurvePoint { temp_c: 55, fan_pct: 45 },
                FanCurvePoint { temp_c: 70, fan_pct: 68 },
                FanCurvePoint { temp_c: 80, fan_pct: 88 },
                FanCurvePoint { temp_c: 85, fan_pct: 100 },
            ],
            hysteresis_c: 3,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum FanDecision {
    FirmwareAuto,
    TargetPct { pct: u32 },
}

impl FanCurve {
    /// Evaluate target fan speed with mandatory floor clamping and thermal auto-override.
    pub fn evaluate(
        &self,
        temp_c: u32,
        last_applied_temp_c: Option<u32>,
        last_applied_pct: Option<u32>,
        safety: &SafetyConfig,
    ) -> FanDecision {
        if temp_c >= safety.thermal_override_c {
            return FanDecision::FirmwareAuto;
        }

        if self.points.is_empty() {
            return FanDecision::FirmwareAuto;
        }

        let mut sorted = self.points.clone();
        sorted.sort_by_key(|p| p.temp_c);

        // Apply hysteresis when cooling down so fans do not oscillate near a threshold.
        if let (Some(prev_temp), Some(prev_pct)) = (last_applied_temp_c, last_applied_pct) {
            if temp_c < prev_temp && prev_temp.saturating_sub(temp_c) <= self.hysteresis_c {
                return FanDecision::TargetPct {
                    pct: prev_pct.clamp(safety.fan_floor_pct, 100),
                };
            }
        }

        let raw_pct = if temp_c <= sorted[0].temp_c {
            sorted[0].fan_pct
        } else if temp_c >= sorted[sorted.len() - 1].temp_c {
            sorted[sorted.len() - 1].fan_pct
        } else {
            let mut interpolated = sorted[sorted.len() - 1].fan_pct;
            for pair in sorted.windows(2) {
                let (lo, hi) = (&pair[0], &pair[1]);
                if temp_c >= lo.temp_c && temp_c <= hi.temp_c {
                    let span = (hi.temp_c - lo.temp_c).max(1) as f64;
                    let t = (temp_c - lo.temp_c) as f64 / span;
                    let val = lo.fan_pct as f64 + t * (hi.fan_pct as f64 - lo.fan_pct as f64);
                    interpolated = val.round() as u32;
                    break;
                }
            }
            interpolated
        };

        FanDecision::TargetPct {
            pct: raw_pct.clamp(safety.fan_floor_pct, 100),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PendingApply {
    pub gpu_index: u32,
    pub label: String,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnstableRecord {
    pub gpu_index: u32,
    pub label: String,
    pub started_at: String,
    pub recovered_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SafetyState {
    pub config: SafetyConfig,
    pub recovered_from_crash: bool,
    pub unstable_history: Vec<UnstableRecord>,
}

/// Points the background service at the settings of the user who installed it.
/// A Windows service runs as LocalSystem, whose own AppData folder is different.
pub const DATA_DIR_ENV: &str = "OPENTUNE_DATA_DIR";

pub fn app_data_dir() -> PathBuf {
    if let Some(dir) = std::env::var_os(DATA_DIR_ENV).filter(|d| !d.is_empty()) {
        return PathBuf::from(dir);
    }
    let base = dirs_next::data_dir()
        .or_else(dirs_next::config_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("OpenWrkz").join("OpenTune");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn atomic_write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create_dir_all failed: {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    let data = serde_json::to_string_pretty(value).map_err(|e| format!("serialize failed: {e}"))?;
    fs::write(&tmp, data).map_err(|e| format!("write tmp failed: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("rename failed: {e}"))?;
    Ok(())
}

pub struct CrashSentinel {
    dir: PathBuf,
}

impl CrashSentinel {
    pub fn new(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        Self { dir }
    }

    pub fn default_location() -> Self {
        Self::new(app_data_dir())
    }

    fn pending_path(&self) -> PathBuf {
        self.dir.join("pending_apply.json")
    }

    fn history_path(&self) -> PathBuf {
        self.dir.join("unstable_history.json")
    }

    pub fn safety_config_path(&self) -> PathBuf {
        self.dir.join("safety.json")
    }

    pub fn load_config(&self) -> SafetyConfig {
        fs::read_to_string(self.safety_config_path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn save_config(&self, cfg: &SafetyConfig) -> Result<(), String> {
        atomic_write_json(&self.safety_config_path(), cfg)
    }

    pub fn mark_pending(&self, gpu_index: u32, label: &str) -> Result<(), String> {
        let record = PendingApply {
            gpu_index,
            label: label.to_string(),
            started_at: chrono::Utc::now().to_rfc3339(),
        };
        atomic_write_json(&self.pending_path(), &record)
    }

    pub fn confirm_stable(&self) -> Result<(), String> {
        let path = self.pending_path();
        if path.exists() {
            fs::remove_file(&path).map_err(|e| format!("remove pending failed: {e}"))?;
        }
        Ok(())
    }

    pub fn load_unstable_history(&self) -> Vec<UnstableRecord> {
        fs::read_to_string(self.history_path())
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    /// If a previous apply never completed confirm_stable(), record it and clear the sentinel.
    pub fn check_unclean_recovery(&self) -> Option<UnstableRecord> {
        let pending_path = self.pending_path();
        if !pending_path.exists() {
            return None;
        }
        let raw = fs::read_to_string(&pending_path).ok()?;
        let pending: PendingApply = serde_json::from_str(&raw).ok()?;
        let record = UnstableRecord {
            gpu_index: pending.gpu_index,
            label: pending.label,
            started_at: pending.started_at,
            recovered_at: chrono::Utc::now().to_rfc3339(),
        };
        let mut history = self.load_unstable_history();
        history.push(record.clone());
        let _ = atomic_write_json(&self.history_path(), &history);
        let _ = fs::remove_file(&pending_path);
        Some(record)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("opentune-test-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn fan_curve_interpolates_and_clamps_floor() {
        let curve = FanCurve::default();
        let safety = SafetyConfig {
            reduce_only: true,
            fan_floor_pct: 35,
            thermal_override_c: 85,
        };
        assert_eq!(
            curve.evaluate(25, None, None, &safety),
            FanDecision::TargetPct { pct: 35 }
        );
        assert_eq!(
            curve.evaluate(70, None, None, &safety),
            FanDecision::TargetPct { pct: 68 }
        );
    }

    #[test]
    fn fan_curve_hysteresis_holds_speed_on_small_drop() {
        let curve = FanCurve::default();
        let safety = SafetyConfig::default();
        assert_eq!(
            curve.evaluate(68, Some(70), Some(68), &safety),
            FanDecision::TargetPct { pct: 68 }
        );
        // Drop larger than hysteresis_c (3C) steps down.
        assert_eq!(
            curve.evaluate(65, Some(70), Some(68), &safety),
            FanDecision::TargetPct { pct: 60 }
        );
    }

    #[test]
    fn fan_curve_thermal_override_returns_firmware_auto() {
        let curve = FanCurve::default();
        let safety = SafetyConfig::default();
        assert_eq!(
            curve.evaluate(85, Some(80), Some(88), &safety),
            FanDecision::FirmwareAuto
        );
        assert_eq!(
            curve.evaluate(92, None, None, &safety),
            FanDecision::FirmwareAuto
        );
    }

    #[test]
    fn crash_sentinel_detects_unclean_recovery() {
        let dir = temp_dir("sentinel");
        let sentinel = CrashSentinel::new(dir.clone());
        assert!(sentinel.check_unclean_recovery().is_none());

        sentinel.mark_pending(0, "llm-efficiency").unwrap();
        let rec = sentinel.check_unclean_recovery().expect("expected recovery record");
        assert_eq!(rec.gpu_index, 0);
        assert_eq!(rec.label, "llm-efficiency");
        assert_eq!(sentinel.load_unstable_history().len(), 1);
        assert!(sentinel.check_unclean_recovery().is_none());

        sentinel.mark_pending(0, "gaming").unwrap();
        sentinel.confirm_stable().unwrap();
        assert!(sentinel.check_unclean_recovery().is_none());

        let _ = fs::remove_dir_all(&dir);
    }
}
