use clap::{Parser, Subcommand};
use opentune_lib::conflicts::detect_conflicts;
use opentune_lib::nvml_backend::{apply_tuning, query_gpus, reset_gpu};
use opentune_lib::profiles::{load_profiles, save_profiles};
use opentune_lib::safety::CrashSentinel;
use opentune_lib::sweep::{run_efficiency_sweep, SweepEngine, SweepRequest};

#[derive(Parser)]
#[command(name = "opentune-cli", about = "Headless CLI for OpenTune (NVML GPU efficiency tuning)")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    /// Print live NVML telemetry for all detected NVIDIA GPUs
    Status {
        #[arg(long)]
        json: bool,
    },
    /// Detect competing GPU/fan tuning processes
    Conflicts,
    /// List saved tuning profiles
    Profiles,
    /// Apply a saved profile to a GPU (requires Administrator for NVML writes)
    Apply {
        profile: String,
        #[arg(long, default_value_t = 0)]
        gpu: u32,
    },
    /// Reset a GPU to driver default power, clocks, and fan policy
    Reset {
        #[arg(long, default_value_t = 0)]
        gpu: u32,
    },
    /// Run an Auto-Efficiency power-limit sweep against a local Ollama or OpenAI-compatible model
    Sweep {
        #[arg(long, default_value_t = 0)]
        gpu: u32,
        #[arg(long)]
        model: String,
        #[arg(long, default_value = "ollama")]
        engine: String,
        #[arg(long, default_value = "http://127.0.0.1:11434")]
        endpoint: String,
        #[arg(long, default_value_t = 5)]
        steps: usize,
        #[arg(long, default_value_t = 97.0)]
        min_retention_pct: f64,
    },
}

#[tokio::main]
async fn main() {
    let cli = Cli::parse();
    match cli.command {
        Commands::Status { json } => match query_gpus() {
            Ok(gpus) => {
                if json {
                    println!("{}", serde_json::to_string_pretty(&gpus).unwrap());
                } else {
                    for g in gpus {
                        let power_str = match g.power_w {
                            Some(w) => format!("{w:.2} W"),
                            None => "N/A".to_string(),
                        };
                        println!(
                            "GPU {}: {} (driver {})",
                            g.index, g.name, g.driver_version
                        );
                        println!(
                            "  Power:  {} / {:.2} W limit (min {:.0} W, default {:.0} W, max {:.0} W)",
                            power_str, g.power_limit_w, g.power_min_w, g.power_default_w, g.power_max_w
                        );
                        println!(
                            "  Clocks: {} MHz core, {} MHz mem | Temp: {} C | Util: {}% GPU / {}% MEM",
                            g.gpu_clock_mhz, g.mem_clock_mhz, g.temp_c, g.gpu_util_pct, g.mem_util_pct
                        );
                        println!(
                            "  VRAM:   {} / {} MiB | Fans: {:?}%",
                            g.vram_used_mb, g.vram_total_mb, g.fan_speeds_pct
                        );
                        if !g.throttle_reasons.is_empty() {
                            println!("  Throttle: {}", g.throttle_reasons.join(", "));
                        }
                    }
                }
            }
            Err(e) => {
                eprintln!("error: {e}");
                std::process::exit(1);
            }
        },
        Commands::Conflicts => {
            let conflicts = detect_conflicts();
            if conflicts.is_empty() {
                println!("No conflicting tuning tools detected.");
            } else {
                for c in conflicts {
                    println!("[WARN] {} ({}): {}", c.tool_name, c.process_name, c.advice);
                }
            }
        }
        Commands::Profiles => {
            let store = load_profiles();
            for p in store.profiles {
                let active = if p.id == store.active_profile_id { "*" } else { " " };
                println!(
                    "{} {} ({}) - {}",
                    active, p.name, p.id, p.description
                );
            }
        }
        Commands::Apply { profile, gpu } => {
            let mut store = load_profiles();
            let Some(p) = store.profiles.iter().find(|x| x.id == profile).cloned() else {
                eprintln!("error: profile '{profile}' not found");
                std::process::exit(1);
            };
            let sentinel = CrashSentinel::default_location();
            let safety = sentinel.load_config();
            let mut req = p.tuning;
            req.gpu_index = gpu;
            if let Err(e) = sentinel.mark_pending(gpu, &p.id) {
                eprintln!("warning: could not write crash sentinel: {e}");
            }
            match apply_tuning(&req, &safety) {
                Ok(res) => {
                    let _ = sentinel.confirm_stable();
                    store.active_profile_id = p.id.clone();
                    let _ = save_profiles(&store);
                    println!("Applied profile '{}' to GPU {}.", p.name, gpu);
                    for w in res.warnings {
                        println!("  [WARN] {w}");
                    }
                    if res.elevation_required {
                        std::process::exit(2);
                    }
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(1);
                }
            }
        }
        Commands::Reset { gpu } => match reset_gpu(gpu) {
            Ok(res) => {
                println!("Reset GPU {} to driver defaults.", gpu);
                for w in res.warnings {
                    println!("  [WARN] {w}");
                }
                if res.elevation_required {
                    std::process::exit(2);
                }
            }
            Err(e) => {
                eprintln!("error: {e}");
                std::process::exit(1);
            }
        },
        Commands::Sweep {
            gpu,
            model,
            engine,
            endpoint,
            steps,
            min_retention_pct,
        } => {
            let eng = if engine.eq_ignore_ascii_case("openai") {
                SweepEngine::Openai
            } else {
                SweepEngine::Ollama
            };
            let safety = CrashSentinel::default_location().load_config();
            let req = SweepRequest {
                gpu_index: gpu,
                engine: eng,
                ollama_endpoint: endpoint,
                model,
                steps,
                min_retention_pct,
            };
            match run_efficiency_sweep(req, &safety).await {
                Ok(res) => {
                    println!("Sweep: {} on {}", res.model, res.gpu_name);
                    println!("Baseline: {:.2} t/s | Winner: {:?} W (saved {:.1}%)", res.baseline_tps, res.winner_power_w, res.power_saved_pct);
                    for p in res.points {
                        let tag = if p.is_winner {
                            " [WINNER]"
                        } else if p.is_pareto {
                            " [PARETO]"
                        } else {
                            ""
                        };
                        println!(
                            "  {:>5.0} W cap | {:>6.1} W avg | {:>6.2} t/s ({:>5.1}%) | {:.3} J/tok{}",
                            p.power_limit_w, p.avg_power_w, p.decode_tps, p.retention_pct, p.joules_per_token, tag
                        );
                    }
                }
                Err(e) => {
                    eprintln!("error: {e}");
                    std::process::exit(1);
                }
            }
        }
    }
}
