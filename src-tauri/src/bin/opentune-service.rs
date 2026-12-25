use opentune_lib::ipc::{ServiceRequest, ServiceResponse, MAX_IPC_MESSAGE_BYTES, PIPE_NAME};
use opentune_lib::nvml_backend::{apply_tuning, query_gpus, reset_gpu, set_fan_pct_or_auto, FanMode};
use opentune_lib::profiles::{load_profiles, match_active_process_profile, save_profiles};
use opentune_lib::safety::{CrashSentinel, FanDecision};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

fn handle_request(req: ServiceRequest) -> ServiceResponse {
    let sentinel = CrashSentinel::default_location();
    let safety = sentinel.load_config();
    match req {
        ServiceRequest::Ping => ServiceResponse::Pong {
            version: env!("CARGO_PKG_VERSION").to_string(),
        },
        ServiceRequest::ApplyTuning { req } => match apply_tuning(&req, &safety) {
            Ok(result) => ServiceResponse::Ok { result },
            Err(message) => ServiceResponse::Error { message },
        },
        ServiceRequest::ResetGpu { gpu_index } => match reset_gpu(gpu_index) {
            Ok(result) => ServiceResponse::Ok { result },
            Err(message) => ServiceResponse::Error { message },
        },
    }
}

/// Live fan-curve watchdog + process-aware profile auto-switch loop.
async fn run_watchdog_loop(shutdown: Arc<AtomicBool>) {
    let mut last_temp: Option<u32> = None;
    let mut last_pct: Option<u32> = None;
    let mut tick: u64 = 0;

    while !shutdown.load(Ordering::Relaxed) {
        let mut store = load_profiles();
        let sentinel = CrashSentinel::default_location();
        let safety = sentinel.load_config();

        // Check process-aware auto-switch every 4s (every 2 ticks).
        if tick % 2 == 0 && store.auto_switch {
            let target = match_active_process_profile(&store.profiles)
                .map(|p| p.id)
                .unwrap_or_else(|| "default".to_string());
            if target != store.active_profile_id {
                if let Some(profile) = store.profiles.iter().find(|p| p.id == target).cloned() {
                    let _ = sentinel.mark_pending(profile.tuning.gpu_index, &profile.id);
                    if apply_tuning(&profile.tuning, &safety).is_ok() {
                        let _ = sentinel.confirm_stable();
                        store.active_profile_id = profile.id;
                        let _ = save_profiles(&store);
                    }
                }
            }
        }

        // Evaluate active fan curve every 2s.
        if let Some(active) = store
            .profiles
            .iter()
            .find(|p| p.id == store.active_profile_id)
        {
            if active.tuning.fan_mode == FanMode::Curve {
                if let Ok(gpus) = query_gpus() {
                    if let Some(gpu) = gpus.iter().find(|g| g.index == active.tuning.gpu_index) {
                        match active
                            .fan_curve
                            .evaluate(gpu.temp_c, last_temp, last_pct, &safety)
                        {
                            FanDecision::FirmwareAuto => {
                                let _ = set_fan_pct_or_auto(gpu.index, None);
                                last_temp = None;
                                last_pct = None;
                            }
                            FanDecision::TargetPct { pct } => {
                                if last_pct != Some(pct) {
                                    let _ = set_fan_pct_or_auto(gpu.index, Some(pct));
                                    last_temp = Some(gpu.temp_c);
                                    last_pct = Some(pct);
                                }
                            }
                        }
                    }
                }
            }
        }

        tick = tick.wrapping_add(1);
        tokio::time::sleep(Duration::from_secs(2)).await;
    }

    // Always hand fan control back to firmware auto on exit.
    let _ = set_fan_pct_or_auto(0, None);
}

#[cfg(windows)]
async fn run_pipe_server(shutdown: Arc<AtomicBool>) -> Result<(), String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::windows::named_pipe::ServerOptions;

    let sentinel = CrashSentinel::default_location();
    if let Some(rec) = sentinel.check_unclean_recovery() {
        eprintln!(
            "Crash sentinel recovered from unclean apply '{}' on GPU {} — resetting to defaults.",
            rec.label, rec.gpu_index
        );
        let _ = reset_gpu(rec.gpu_index);
    }

    let watchdog_flag = shutdown.clone();
    let watchdog = tokio::spawn(run_watchdog_loop(watchdog_flag));

    let mut first = true;
    while !shutdown.load(Ordering::Relaxed) {
        let server = ServerOptions::new()
            .first_pipe_instance(first)
            .create(PIPE_NAME)
            .map_err(|e| format!("failed to create named pipe: {e}"))?;
        first = false;

        tokio::select! {
            connected = server.connect() => {
                if let Err(e) = connected {
                    eprintln!("pipe accept error: {e}");
                    continue;
                }
                tokio::spawn(async move {
                    let mut s = server;
                    let mut buf = vec![0u8; MAX_IPC_MESSAGE_BYTES];
                    match s.read(&mut buf).await {
                        Ok(n) if n > 0 => {
                            let resp = match serde_json::from_slice::<ServiceRequest>(&buf[..n]) {
                                Ok(req) => handle_request(req),
                                Err(e) => ServiceResponse::Error {
                                    message: format!("invalid request: {e}"),
                                },
                            };
                            if let Ok(bytes) = serde_json::to_vec(&resp) {
                                let _ = s.write_all(&bytes).await;
                            }
                        }
                        _ => {}
                    }
                });
            }
            _ = tokio::signal::ctrl_c() => {
                shutdown.store(true, Ordering::SeqCst);
                break;
            }
            _ = tokio::time::sleep(Duration::from_millis(500)) => {}
        }
    }

    let _ = watchdog.await;
    Ok(())
}

#[cfg(windows)]
fn install_windows_service() -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| format!("current_exe failed: {e}"))?;
    let bin_path = format!("\"{}\" --service", exe.display());
    let status = std::process::Command::new("sc.exe")
        .args([
            "create",
            "OpenTuneService",
            &format!("binPath={bin_path}"),
            "start=",
            "auto",
            "DisplayName=",
            "OpenTune GPU Tuning Service",
        ])
        .status()
        .map_err(|e| format!("failed to invoke sc.exe: {e}"))?;
    if !status.success() {
        return Err("sc.exe create failed (run as Administrator)".to_string());
    }
    println!("Installed OpenTuneService. Start with: sc.exe start OpenTuneService");
    Ok(())
}

#[cfg(windows)]
fn uninstall_windows_service() -> Result<(), String> {
    let _ = std::process::Command::new("sc.exe")
        .args(["stop", "OpenTuneService"])
        .status();
    let status = std::process::Command::new("sc.exe")
        .args(["delete", "OpenTuneService"])
        .status()
        .map_err(|e| format!("failed to invoke sc.exe: {e}"))?;
    if !status.success() {
        return Err("sc.exe delete failed (run as Administrator)".to_string());
    }
    println!("Removed OpenTuneService.");
    Ok(())
}

#[cfg(windows)]
mod win_scm {
    use super::*;
    use std::ffi::OsString;
    use windows_service::{
        define_windows_service,
        service::{
            ServiceControl, ServiceControlAccept, ServiceExitCode, ServiceState, ServiceStatus,
            ServiceType,
        },
        service_control_handler::{self, ServiceControlHandlerResult},
        service_dispatcher,
    };

    const SERVICE_NAME: &str = "OpenTuneService";
    define_windows_service!(ffi_service_main, service_main);

    pub fn dispatch() -> Result<(), String> {
        service_dispatcher::start(SERVICE_NAME, ffi_service_main)
            .map_err(|e| format!("service dispatcher failed: {e}"))
    }

    fn service_main(_args: Vec<OsString>) {
        let shutdown = Arc::new(AtomicBool::new(false));
        let handler_flag = shutdown.clone();

        let status_handle = match service_control_handler::register(
            SERVICE_NAME,
            move |control_event| match control_event {
                ServiceControl::Stop | ServiceControl::Shutdown => {
                    handler_flag.store(true, Ordering::SeqCst);
                    ServiceControlHandlerResult::NoError
                }
                ServiceControl::Interrogate => ServiceControlHandlerResult::NoError,
                _ => ServiceControlHandlerResult::NotImplemented,
            },
        ) {
            Ok(h) => h,
            Err(_) => return,
        };

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Running,
            controls_accepted: ServiceControlAccept::STOP | ServiceControlAccept::SHUTDOWN,
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });

        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build();
        if let Ok(rt) = rt {
            let _ = rt.block_on(run_pipe_server(shutdown));
        }

        let _ = status_handle.set_service_status(ServiceStatus {
            service_type: ServiceType::OWN_PROCESS,
            current_state: ServiceState::Stopped,
            controls_accepted: ServiceControlAccept::empty(),
            exit_code: ServiceExitCode::Win32(0),
            checkpoint: 0,
            wait_hint: Duration::default(),
            process_id: None,
        });
    }
}

#[cfg(not(windows))]
async fn run_pipe_server(_shutdown: Arc<AtomicBool>) -> Result<(), String> {
    Err("opentune-service is currently Windows-only.".to_string())
}

fn main() {
    let args: Vec<String> = std::env::args().collect();

    #[cfg(windows)]
    if args.iter().any(|a| a == "--install") {
        if let Err(e) = install_windows_service() {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        return;
    }

    #[cfg(windows)]
    if args.iter().any(|a| a == "--uninstall") {
        if let Err(e) = uninstall_windows_service() {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        return;
    }

    #[cfg(windows)]
    if args.iter().any(|a| a == "--service") {
        if let Err(e) = win_scm::dispatch() {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        return;
    }

    if args.iter().any(|a| a == "--console") || cfg!(not(windows)) {
        println!("opentune-service listening on {PIPE_NAME} (fan-curve watchdog + auto-switch enabled)");
        let shutdown = Arc::new(AtomicBool::new(false));
        let rt = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .expect("failed to build tokio runtime");
        if let Err(e) = rt.block_on(run_pipe_server(shutdown)) {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        return;
    }

    println!("Usage: opentune-service [--console | --install | --uninstall | --service]");
}
