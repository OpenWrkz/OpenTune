# OpenTune MVP Design

## Goal

Provide an open-source, local-first GPU efficiency tuner for Windows + NVIDIA GPUs that uses only public NVML APIs (no custom kernel drivers and no in-game overlay injection) and pairs tuning with measured local LLM workloads.

## Architecture

- **Frontend:** React 19, TypeScript, Vite 7, Tailwind CSS v4, Recharts, Phosphor Icons.
- **Desktop shell:** Tauri v2 (`opentune`).
- **Headless CLI:** `opentune-cli` for multi-GPU rigs and automation.
- **Service daemon:** `opentune-service` listening on `\\.\pipe\OpenTuneService` (console mode implemented in MVP; full Windows Service installer in a follow-up).
- **Shared Rust core (`opentune_lib`):**
  - `nvml_backend` — read/write NVML wrapper with strict clamping and error translation.
  - `safety` — `SafetyConfig`, `FanCurve` evaluator (hysteresis, floor, thermal override), and `CrashSentinel`.
  - `profiles` — built-in/custom profiles and process matching via `sysinfo`.
  - `conflicts` — running tuner/fan tool detector.
  - `sweep` — Ollama Auto-Efficiency power-limit sweep with Pareto frontier calculation.
  - `ipc` — bounded JSON protocol definitions for named-pipe IPC.

## Non-goals for MVP

- Undocumented NVAPI per-point V/F curve editor
- PawnIO or any kernel driver for motherboard/CPU fans
- AMD (`ADLX`) or Linux (`sysfs`/NVML) backends
- In-game DLL overlay injection (avoids anti-cheat issues)
