# Changelog

All notable changes to OpenTune are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-24

### Added
- Public NVML telemetry and tuning backend (`nvml_backend`) with strict clamping and Reduce-Only safe mode.
- Crash sentinel (`pending_apply.json`) with unclean-recovery reset and history log.
- Fan curve evaluator with hysteresis, minimum floor, and firmware auto override threshold.
- Process-aware workload profiles (`Stock Default`, `LLM Efficiency`, `Gaming Balanced`, `Quiet / Idle`).
- Conflict detector for competing GPU/fan tuning tools.
- Auto-Efficiency sweep against local Ollama models with watts-vs-t/s Pareto selection.
- Tauri v2 desktop app (`opentune`), headless CLI (`opentune-cli`), and foreground named-pipe daemon (`opentune-service --console`).
