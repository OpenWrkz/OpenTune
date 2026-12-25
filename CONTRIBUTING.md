# Contributing to OpenTune

Thanks for contributing to OpenTune.

## Development setup

- Windows 10/11 with an NVIDIA GPU (or unit tests on any OS)
- Node.js 18+ and Rust (`rustup` + `cargo`)

```sh
npm install
npm run build
cd src-tauri
cargo test
```

## Pull requests

1. Keep MVP hardware writes strictly within public NVML APIs (no WinRing0 or unsigned kernel drivers).
2. Add unit tests for pure logic (clamping, fan curves, Pareto selection, conflict matching).
3. Do not commit logs, personal paths, or binaries.
