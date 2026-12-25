# Changelog

All notable changes to OpenTune are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-24

### Added
- Named-pipe IPC client in `opentune_lib::ipc` with automatic fallback to direct NVML and live service status in the UI footer.
- Live 2-second fan-curve watchdog and 4-second process auto-switch loop in `opentune-service`, with Windows SCM support (`--service`, `--install`, `--uninstall`, `--console`) and firmware-auto restore on shutdown.
- Persistent `save_fan_curve` command and **Save Curve** button in the Fan Curve view.
- OpenAI-compatible local runner support (`--engine openai`, LM Studio, vLLM, `llama-server`) in Auto-Efficiency sweeps.
- Automated Windows release workflow (`.github/workflows/release.yml`) with SHA-256 checksums on `v*` tags.

### Changed
- Redesigned the UI in a 2D editorial engineering style with a floating frosted-glass pill header (wordmark only), hairline rows, tactile pill buttons, `framer-motion` transitions, and dark/light themes.
- Replaced `power_w: 0.0` fallback with `Option<f64>` (`N/A` in UI and CLI when NVML does not report power draw).
- Replaced the README tab tour GIF with a progressive end-to-end efficiency workflow GIF.

## [0.1.0] - 2026-12-24

### Added
- Initial MVP with public NVML telemetry and tuning, crash sentinel, fan-curve evaluator, profiles, conflict detector, Ollama sweep, Tauri v2 app, CLI, and foreground daemon.
