use serde::{Deserialize, Serialize};
use sysinfo::System;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConflictWarning {
    pub process_name: String,
    pub tool_name: String,
    pub advice: String,
}

const KNOWN_CONFLICTS: &[(&str, &str, &str)] = &[
    (
        "msiafterburner.exe",
        "MSI Afterburner",
        "Close or disable startup apply in Afterburner so it does not overwrite OpenTune power limits or fan curves.",
    ),
    (
        "rtss.exe",
        "RivaTuner Statistics Server",
        "RTSS can stay running for frame pacing, though it is commonly paired with Afterburner.",
    ),
    (
        "fancontrol.exe",
        "FanControl",
        "Only one tool should drive GPU fans. Disable GPU fan curves in either FanControl or OpenTune.",
    ),
    (
        "armourycrate.exe",
        "ASUS Armoury Crate",
        "Armoury Crate profiles may override GPU power limits when switching modes.",
    ),
    (
        "gputweakiii.exe",
        "ASUS GPU Tweak III",
        "Close GPU Tweak III before applying OpenTune settings to avoid conflicting NVML/NVAPI writes.",
    ),
    (
        "icue.exe",
        "Corsair iCUE",
        "If iCUE controls case or GPU-linked fans, keep OpenTune GPU fan control in Auto or monitor for conflicts.",
    ),
    (
        "aorus engine.exe",
        "Gigabyte Aorus Engine",
        "Close Aorus Engine before tuning so both apps do not write power or fan limits.",
    ),
];

pub fn detect_conflicts_from_names(names: &[String]) -> Vec<ConflictWarning> {
    let lower: Vec<String> = names.iter().map(|n| n.to_ascii_lowercase()).collect();
    let mut found = Vec::new();
    for (exe, tool, advice) in KNOWN_CONFLICTS {
        if lower.iter().any(|n| n == exe) {
            found.push(ConflictWarning {
                process_name: (*exe).to_string(),
                tool_name: (*tool).to_string(),
                advice: (*advice).to_string(),
            });
        }
    }
    found
}

pub fn detect_conflicts() -> Vec<ConflictWarning> {
    let mut sys = System::new();
    sys.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let names: Vec<String> = sys
        .processes()
        .values()
        .map(|p| p.name().to_string_lossy().to_string())
        .collect();
    detect_conflicts_from_names(&names)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_known_conflicts_case_insensitively() {
        let names = vec![
            "explorer.exe".to_string(),
            "MSIAfterburner.exe".to_string(),
            "fancontrol.exe".to_string(),
        ];
        let found = detect_conflicts_from_names(&names);
        assert_eq!(found.len(), 2);
        assert!(found.iter().any(|c| c.tool_name == "MSI Afterburner"));
        assert!(found.iter().any(|c| c.tool_name == "FanControl"));
    }

    #[test]
    fn returns_empty_when_no_conflicts() {
        let names = vec!["ollama.exe".to_string(), "code.exe".to_string()];
        assert!(detect_conflicts_from_names(&names).is_empty());
    }
}
