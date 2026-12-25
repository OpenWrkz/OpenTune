<div align="center">

<img src="assets/opentune-logo-transparent.png" alt="OpenTune logo" width="140" />

# OpenTune

**Measured GPU efficiency, not guesswork.**

[![CI](https://github.com/OpenWrkz/OpenTune/actions/workflows/ci.yml/badge.svg)](https://github.com/OpenWrkz/OpenTune/actions/workflows/ci.yml)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20NVIDIA%20NVML-0078D6)](https://github.com/OpenWrkz/OpenTune)
[![MIT license](https://img.shields.io/badge/license-MIT-f4c430)](LICENSE)

[Design](docs/DESIGN.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Good first issues](https://github.com/OpenWrkz/OpenTune/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)

<img src="assets/demo.gif" alt="OpenTune workflow: starts under 115 W load, runs an Auto-Efficiency sweep plotting the Pareto curve, saves the 96 W winner as the LLM Efficiency profile, enables auto-switching, and returns to telemetry showing lower power and temperature." width="820" />

<sub>Example workflow rendered with sample RTX 4060 data. Real NVML values and Ollama/OpenAI-compatible sweep measurements appear when running locally on Windows with an NVIDIA GPU.</sub>

</div>

OpenTune is an open-source, local-first GPU tuning app built with Tauri v2, Rust, and React. It uses NVIDIA's public NVML library (`nvml.dll`) with no custom kernel driver, no WinRing0, and no in-game overlay injection.

Most tuning tools optimize for maximum clocks or ignore local AI workloads. OpenTune is built to lower power and heat while proving how your real workload performs — including an Auto-Efficiency sweep that measures local Ollama or OpenAI-compatible (LM Studio, vLLM, `llama-server`) decode tokens/sec, average watts, and joules per token across power caps.

## Install

Download a release from [Releases](https://github.com/OpenWrkz/OpenTune/releases/latest) (built automatically on `v*` tags), or build from source.

Prerequisites: Windows 10/11, an NVIDIA GPU and driver, Node.js 18+, Rust (`rustup` + `cargo`), and [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```sh
git clone https://github.com/OpenWrkz/OpenTune.git
cd OpenTune
npm install
npm run tauri -- dev
```

To build the headless CLI and Windows service daemon:

```sh
cd src-tauri
cargo build --bins
```

## Use

### Desktop app

1. **Telemetry** — live power draw (shows `N/A` if the GPU/driver does not report it), temperature, clocks, fan speeds, VRAM, throttle reasons, and CSV export.
2. **Tuning** — power limit slider clamped to NVML constraints, optional max GPU clock cap, core/memory offsets, a one-click Efficiency Undervolt preset (positive core offset + capped clock), and a Reduce-Only safe mode enabled by default.
3. **Fan Curve** — curve editor with hysteresis, minimum fan floor, mandatory firmware auto override threshold, and persistent **Save Curve**.
4. **Auto-Efficiency** — select **Ollama** or **OpenAI / LM Studio**, set a minimum tokens/sec retention target (default 97%), run the sweep, inspect the watts-vs-t/s Pareto chart, and save the winning power cap to the `LLM Efficiency` profile.
5. **Profiles** — manage `Stock Default`, `LLM Efficiency`, `Gaming Balanced`, and `Quiet / Idle` profiles with automatic process switching.

### Background service (`opentune-service`)

The service listens on `\\.\pipe\OpenTuneService` (used automatically by the desktop app when running), runs the live 2-second fan-curve watchdog and 4-second process auto-switch loop, and restores firmware auto fans on shutdown.

```powershell
# Run in foreground (Administrator)
opentune-service.exe --console

# Install / remove Windows Service (Administrator)
opentune-service.exe --install
sc.exe start OpenTuneService
opentune-service.exe --uninstall
```

### Headless CLI

```sh
opentune-cli status
opentune-cli status --json
opentune-cli conflicts
opentune-cli profiles
opentune-cli apply llm-efficiency --gpu 0
opentune-cli reset --gpu 0
opentune-cli sweep --gpu 0 --engine ollama --model llama3.1:8b --steps 5 --min-retention-pct 97
opentune-cli sweep --gpu 0 --engine openai --endpoint http://127.0.0.1:1234 --model local-model
```

Write commands (`apply`, `reset`, `sweep`) require Administrator privileges unless executed via the installed `opentune-service`.

## Safety

- **No custom kernel driver:** OpenTune only calls public NVML APIs shipped with the NVIDIA driver. It never installs WinRing0 or `RTCore64.sys`.
- **Reduce-Only default:** By default, OpenTune clamps power limits to the card's default TDP or lower and limits clock offsets to conservative bounds.
- **Crash sentinel:** Before applying settings, OpenTune writes `pending_apply.json` atomically. If a run exits uncleanly before confirming stability, the next launch logs the event and resets GPU defaults.
- **Fan safety override:** The curve evaluator enforces a minimum floor and hands control back to firmware auto at or above the thermal override threshold (default 85 °C).
- **Conflict detection:** Warns if MSI Afterburner, RTSS, FanControl, Armoury Crate, GPU Tweak III, iCUE, or Aorus Engine are running.

## Privacy

- All telemetry, profiles, and sweep results stay on your machine under `%APPDATA%\OpenWrkz\OpenTune`.
- Network calls go only to the local Ollama or OpenAI-compatible endpoint you configure for Auto-Efficiency sweeps.
- No accounts, subscriptions, or telemetry.

## Limitations

- **Windows + NVIDIA:** AMD (`ADLX`), Linux (`sysfs`/NVML), and motherboard/CPU fan control are not included.
- **Public NVML only:** Per-point voltage/frequency curve editing requires undocumented NVAPI and is out of scope.
- **Power/fan reporting varies by card:** Some AIB/OEM GPUs return `NotSupported` for NVML instant power draw (`N/A`) or manual fan writes.
- **Admin required for writes:** Read-only telemetry works unprivileged, but changing power limits, clocks, or fans requires Administrator rights (or the installed `opentune-service`).
- **Unsigned builds:** Early release binaries are unsigned and may trigger Windows SmartScreen warnings.
- **Use at your own risk:** Hardware tuning can cause driver resets or system instability. Start in Reduce-Only mode.

## Contributing

Bug reports, hardware compatibility notes, and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

---

Part of [OpenWrkz](https://github.com/OpenWrkz) — open, local-first tools. [MIT license](LICENSE).
