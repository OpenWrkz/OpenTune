# Changelog

All notable changes to OpenTune are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-25

### Added
- Sweeps show each result as it is measured, and can be cancelled from the app or with Ctrl+C in the CLI.
- Fan curves are edited by dragging points, and saved to the profile you choose.
- A clear message when no NVIDIA GPU is found, when administrator rights are missing, and when a feature needs the background service.

### Changed
- Power and temperature have separate live charts with a hover readout. The app no longer depends on Recharts, which halves the bundle.
- Fonts are bundled instead of loaded from Google, so the app makes no outside requests.
- Built-in profile descriptions say what each profile really does.

### Fixed
- **A sweep that failed part-way left the GPU at a reduced power cap.** It is now always reset.
- A sweep without administrator rights reported a winner although no cap had been applied. It now stops and says why.
- The installed service read LocalSystem's settings folder, so saved fan curves and auto-switch never took effect.
- The service's pipe only accepted administrators, so the desktop app couldn't use it.
- `opentune-service --install` passed its arguments to `sc.exe` in a form it can reject.
- Fans are handed back to the driver when the active profile stops using a curve, on the GPU that was being driven.
- The fan curve page overwrote your saved curve with the default one.
- A profile was marked active even when it couldn't be applied.
- The sweep chart only fitted one GPU's range of watts and speeds, and errors appeared with a green tick.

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
