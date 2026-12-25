use crate::safety::SafetyConfig;
use nvml_wrapper::enum_wrappers::device::Clock;
use nvml_wrapper::error::NvmlError;
use nvml_wrapper::Nvml;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuSnapshot {
    pub index: u32,
    pub name: String,
    pub uuid: String,
    pub driver_version: String,
    pub power_w: Option<f64>,
    pub power_limit_w: f64,
    pub power_min_w: f64,
    pub power_default_w: f64,
    pub power_max_w: f64,
    pub total_energy_mj: Option<u64>,
    pub temp_c: u32,
    pub gpu_clock_mhz: u32,
    pub mem_clock_mhz: u32,
    pub fan_speeds_pct: Vec<u32>,
    pub gpu_util_pct: u32,
    pub mem_util_pct: u32,
    pub vram_used_mb: u64,
    pub vram_total_mb: u64,
    pub throttle_reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum FanMode {
    Auto,
    Curve,
    ManualPct { pct: u32 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TuningRequest {
    pub gpu_index: u32,
    pub power_limit_w: Option<f64>,
    pub max_gpu_clock_mhz: Option<u32>,
    pub core_offset_mhz: i32,
    pub mem_offset_mhz: i32,
    pub fan_mode: FanMode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClampedTuning {
    pub power_limit_mw: Option<u32>,
    pub max_gpu_clock_mhz: Option<u32>,
    pub core_offset_mhz: i32,
    pub mem_offset_mhz: i32,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApplyResult {
    pub applied: ClampedTuning,
    pub warnings: Vec<String>,
    pub elevation_required: bool,
}

/// Pure validation & clamping logic before touching NVML.
pub fn clamp_tuning_request(
    req: &TuningRequest,
    min_mw: u32,
    default_mw: u32,
    max_mw: u32,
    safety: &SafetyConfig,
) -> ClampedTuning {
    let mut warnings = Vec::new();
    let effective_max_mw = if safety.reduce_only {
        default_mw.min(max_mw)
    } else {
        max_mw
    };

    let power_limit_mw = req.power_limit_w.map(|w| {
        let requested_mw = (w * 1000.0).round().max(0.0) as u32;
        let clamped = requested_mw.clamp(min_mw, effective_max_mw);
        if clamped != requested_mw {
            warnings.push(format!(
                "Power limit clamped from {:.1} W to {:.1} W (allowed {:.1}–{:.1} W{}).",
                requested_mw as f64 / 1000.0,
                clamped as f64 / 1000.0,
                min_mw as f64 / 1000.0,
                effective_max_mw as f64 / 1000.0,
                if safety.reduce_only { ", reduce-only" } else { "" }
            ));
        }
        clamped
    });

    // Safe bounds for clock offsets in MVP (public NVML).
    let (core_min, core_max) = if safety.reduce_only { (-300, 150) } else { (-300, 300) };
    let (mem_min, mem_max) = if safety.reduce_only { (-500, 500) } else { (-500, 1500) };

    let core_offset_mhz = req.core_offset_mhz.clamp(core_min, core_max);
    if core_offset_mhz != req.core_offset_mhz {
        warnings.push(format!(
            "Core offset clamped to {} MHz (allowed {} to {} MHz).",
            core_offset_mhz, core_min, core_max
        ));
    }

    let mem_offset_mhz = req.mem_offset_mhz.clamp(mem_min, mem_max);
    if mem_offset_mhz != req.mem_offset_mhz {
        warnings.push(format!(
            "Memory offset clamped to {} MHz (allowed {} to {} MHz).",
            mem_offset_mhz, mem_min, mem_max
        ));
    }

    let max_gpu_clock_mhz = req.max_gpu_clock_mhz.map(|c| {
        let clamped = c.clamp(300, 3500);
        if clamped != c {
            warnings.push(format!("Max GPU clock clamped to {} MHz.", clamped));
        }
        clamped
    });

    ClampedTuning {
        power_limit_mw,
        max_gpu_clock_mhz,
        core_offset_mhz,
        mem_offset_mhz,
        warnings,
    }
}

fn format_throttle_reasons(bits: nvml_wrapper::bitmasks::device::ThrottleReasons) -> Vec<String> {
    let mut out = Vec::new();
    let raw = format!("{bits:?}");
    for label in [
        "SW_POWER_CAP",
        "HW_SLOWDOWN",
        "HW_THERMAL_SLOWDOWN",
        "HW_POWER_BRAKE_SLOWDOWN",
        "SW_THERMAL_SLOWDOWN",
        "SYNC_BOOST",
    ] {
        if raw.contains(label) {
            out.push(label.to_string());
        }
    }
    out
}

pub fn query_gpus() -> Result<Vec<GpuSnapshot>, String> {
    let nvml = Nvml::init().map_err(|e| format!("NVML init failed: {e}"))?;
    let driver_version = nvml
        .sys_driver_version()
        .unwrap_or_else(|_| "unknown".to_string());
    let count = nvml
        .device_count()
        .map_err(|e| format!("NVML device_count failed: {e}"))?;

    let mut out = Vec::with_capacity(count as usize);
    for idx in 0..count {
        let dev = nvml
            .device_by_index(idx)
            .map_err(|e| format!("NVML device_by_index({idx}) failed: {e}"))?;
        let name = dev.name().unwrap_or_else(|_| format!("GPU {idx}"));
        let uuid = dev.uuid().unwrap_or_default();
        let power_w = dev.power_usage().ok().map(|mw| mw as f64 / 1000.0);
        let power_limit_w = dev.enforced_power_limit().unwrap_or(0) as f64 / 1000.0;
        let (power_min_w, power_max_w) = dev
            .power_management_limit_constraints()
            .map(|c| (c.min_limit as f64 / 1000.0, c.max_limit as f64 / 1000.0))
            .unwrap_or((power_limit_w, power_limit_w));
        let power_default_w = dev
            .power_management_limit_default()
            .map(|d| d as f64 / 1000.0)
            .unwrap_or(power_limit_w);
        let total_energy_mj = dev.total_energy_consumption().ok();
        let temp_c = dev
            .temperature(nvml_wrapper::enum_wrappers::device::TemperatureSensor::Gpu)
            .unwrap_or(0);
        let gpu_clock_mhz = dev.clock_info(Clock::Graphics).unwrap_or(0);
        let mem_clock_mhz = dev.clock_info(Clock::Memory).unwrap_or(0);

        let num_fans = dev.num_fans().unwrap_or(1).max(1);
        let mut fan_speeds_pct = Vec::new();
        for f in 0..num_fans {
            if let Ok(speed) = dev.fan_speed(f) {
                fan_speeds_pct.push(speed);
            }
        }

        let (gpu_util_pct, mem_util_pct) = dev
            .utilization_rates()
            .map(|u| (u.gpu, u.memory))
            .unwrap_or((0, 0));
        let (vram_used_mb, vram_total_mb) = dev
            .memory_info()
            .map(|m| (m.used / (1024 * 1024), m.total / (1024 * 1024)))
            .unwrap_or((0, 0));
        let throttle_reasons = dev
            .current_throttle_reasons()
            .map(format_throttle_reasons)
            .unwrap_or_default();

        out.push(GpuSnapshot {
            index: idx,
            name,
            uuid,
            driver_version: driver_version.clone(),
            power_w,
            power_limit_w,
            power_min_w,
            power_default_w,
            power_max_w,
            total_energy_mj,
            temp_c,
            gpu_clock_mhz,
            mem_clock_mhz,
            fan_speeds_pct,
            gpu_util_pct,
            mem_util_pct,
            vram_used_mb,
            vram_total_mb,
            throttle_reasons,
        });
    }
    Ok(out)
}

fn push_nvml_err(label: &str, err: NvmlError, warnings: &mut Vec<String>, elev: &mut bool) {
    match err {
        NvmlError::NoPermission => {
            *elev = true;
            warnings.push(format!("{label}: Administrator privileges required."));
        }
        NvmlError::NotSupported => {
            warnings.push(format!("{label}: Not supported by this GPU/driver."));
        }
        other => warnings.push(format!("{label}: {other}")),
    }
}

pub fn apply_tuning(req: &TuningRequest, safety: &SafetyConfig) -> Result<ApplyResult, String> {
    let nvml = Nvml::init().map_err(|e| format!("NVML init failed: {e}"))?;
    let mut dev = nvml
        .device_by_index(req.gpu_index)
        .map_err(|e| format!("GPU {} not found: {e}", req.gpu_index))?;

    let constraints = dev
        .power_management_limit_constraints()
        .map_err(|e| format!("power constraints failed: {e}"))?;
    let default_mw = dev
        .power_management_limit_default()
        .unwrap_or(constraints.max_limit);

    let clamped = clamp_tuning_request(
        req,
        constraints.min_limit,
        default_mw,
        constraints.max_limit,
        safety,
    );

    let mut warnings = clamped.warnings.clone();
    let mut elevation_required = false;

    if let Some(mw) = clamped.power_limit_mw {
        if let Err(e) = dev.set_power_management_limit(mw) {
            push_nvml_err("Power limit", e, &mut warnings, &mut elevation_required);
        }
    }

    match clamped.max_gpu_clock_mhz {
        Some(max_clk) => {
            if let Err(e) = dev.set_gpu_locked_clocks(
                nvml_wrapper::enums::device::GpuLockedClocksSetting::Numeric {
                    min_clock_mhz: 210,
                    max_clock_mhz: max_clk,
                },
            ) {
                push_nvml_err("Locked GPU clock", e, &mut warnings, &mut elevation_required);
            }
        }
        None => {
            if let Err(e) = dev.reset_gpu_locked_clocks() {
                if !matches!(e, NvmlError::NoPermission | NvmlError::NotSupported) {
                    warnings.push(format!("Reset locked GPU clock: {e}"));
                }
            }
        }
    }

    if let Err(e) = dev.set_gpc_clock_vf_offset(clamped.core_offset_mhz) {
        if clamped.core_offset_mhz != 0 {
            push_nvml_err("Core clock offset", e, &mut warnings, &mut elevation_required);
        }
    }

    if let Err(e) = dev.set_mem_clock_vf_offset(clamped.mem_offset_mhz) {
        if clamped.mem_offset_mhz != 0 {
            push_nvml_err("Memory clock offset", e, &mut warnings, &mut elevation_required);
        }
    }

    match req.fan_mode {
        FanMode::Auto => {
            let num_fans = dev.num_fans().unwrap_or(1).max(1);
            for f in 0..num_fans {
                if let Err(e) = dev.set_default_fan_speed(f) {
                    if !matches!(e, NvmlError::NoPermission | NvmlError::NotSupported) {
                        warnings.push(format!("Fan {f} auto restore: {e}"));
                    }
                }
            }
        }
        FanMode::ManualPct { pct } => {
            let safe_pct = pct.clamp(safety.fan_floor_pct, 100);
            let num_fans = dev.num_fans().unwrap_or(1).max(1);
            for f in 0..num_fans {
                if let Err(e) = dev.set_fan_speed(f, safe_pct) {
                    push_nvml_err(&format!("Fan {f} speed"), e, &mut warnings, &mut elevation_required);
                }
            }
        }
        FanMode::Curve => {
            // Active curve loop is driven by opentune-service or UI timer.
        }
    }

    Ok(ApplyResult {
        applied: clamped,
        warnings,
        elevation_required,
    })
}

pub fn set_fan_pct_or_auto(gpu_index: u32, pct: Option<u32>) -> Result<(), String> {
    let nvml = Nvml::init().map_err(|e| format!("NVML init failed: {e}"))?;
    let mut dev = nvml
        .device_by_index(gpu_index)
        .map_err(|e| format!("GPU {gpu_index} not found: {e}"))?;
    let num_fans = dev.num_fans().unwrap_or(1).max(1);
    for f in 0..num_fans {
        match pct {
            Some(p) => dev
                .set_fan_speed(f, p.clamp(0, 100))
                .map_err(|e| format!("set_fan_speed({f}) failed: {e}"))?,
            None => dev
                .set_default_fan_speed(f)
                .map_err(|e| format!("set_default_fan_speed({f}) failed: {e}"))?,
        }
    }
    Ok(())
}

pub fn reset_gpu(gpu_index: u32) -> Result<ApplyResult, String> {
    let nvml = Nvml::init().map_err(|e| format!("NVML init failed: {e}"))?;
    let mut dev = nvml
        .device_by_index(gpu_index)
        .map_err(|e| format!("GPU {gpu_index} not found: {e}"))?;
    let default_mw = dev
        .power_management_limit_default()
        .unwrap_or(0);

    let mut warnings = Vec::new();
    let mut elevation_required = false;

    if default_mw > 0 {
        if let Err(e) = dev.set_power_management_limit(default_mw) {
            push_nvml_err("Reset power limit", e, &mut warnings, &mut elevation_required);
        }
    }
    if let Err(e) = dev.reset_gpu_locked_clocks() {
        push_nvml_err("Reset locked clocks", e, &mut warnings, &mut elevation_required);
    }
    if let Err(e) = dev.set_gpc_clock_vf_offset(0) {
        if !matches!(e, NvmlError::NotSupported) {
            push_nvml_err("Reset core offset", e, &mut warnings, &mut elevation_required);
        }
    }
    if let Err(e) = dev.set_mem_clock_vf_offset(0) {
        if !matches!(e, NvmlError::NotSupported) {
            push_nvml_err("Reset memory offset", e, &mut warnings, &mut elevation_required);
        }
    }
    let num_fans = dev.num_fans().unwrap_or(1).max(1);
    for f in 0..num_fans {
        if let Err(e) = dev.set_default_fan_speed(f) {
            if !matches!(e, NvmlError::NotSupported) {
                push_nvml_err(&format!("Reset fan {f}"), e, &mut warnings, &mut elevation_required);
            }
        }
    }

    Ok(ApplyResult {
        applied: ClampedTuning {
            power_limit_mw: if default_mw > 0 { Some(default_mw) } else { None },
            max_gpu_clock_mhz: None,
            core_offset_mhz: 0,
            mem_offset_mhz: 0,
            warnings: warnings.clone(),
        },
        warnings,
        elevation_required,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reduce_only_clamps_power_to_default() {
        let req = TuningRequest {
            gpu_index: 0,
            power_limit_w: Some(400.0),
            max_gpu_clock_mhz: None,
            core_offset_mhz: 250,
            mem_offset_mhz: 900,
            fan_mode: FanMode::Auto,
        };
        let safety = SafetyConfig::default();
        let clamped = clamp_tuning_request(&req, 200_000, 300_000, 350_000, &safety);
        assert_eq!(clamped.power_limit_mw, Some(300_000));
        assert_eq!(clamped.core_offset_mhz, 150);
        assert_eq!(clamped.mem_offset_mhz, 500);
        assert!(!clamped.warnings.is_empty());
    }

    #[test]
    fn clamps_below_min_power_limit() {
        let req = TuningRequest {
            gpu_index: 0,
            power_limit_w: Some(50.0),
            max_gpu_clock_mhz: None,
            core_offset_mhz: 0,
            mem_offset_mhz: 0,
            fan_mode: FanMode::Auto,
        };
        let safety = SafetyConfig::default();
        let clamped = clamp_tuning_request(&req, 90_000, 115_000, 115_000, &safety);
        assert_eq!(clamped.power_limit_mw, Some(90_000));
    }
}
