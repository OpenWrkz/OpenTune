use opentune_lib::ipc::{ServiceRequest, ServiceResponse, MAX_IPC_MESSAGE_BYTES, PIPE_NAME};
use opentune_lib::nvml_backend::{apply_tuning, reset_gpu};
use opentune_lib::safety::CrashSentinel;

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

#[cfg(windows)]
async fn run_pipe_server() -> Result<(), String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::windows::named_pipe::ServerOptions;

    println!("opentune-service listening on {PIPE_NAME}");
    let sentinel = CrashSentinel::default_location();
    if let Some(rec) = sentinel.check_unclean_recovery() {
        eprintln!(
            "Crash sentinel recovered from unclean apply '{}' on GPU {} — resetting to defaults.",
            rec.label, rec.gpu_index
        );
        let _ = reset_gpu(rec.gpu_index);
    }

    let mut first = true;
    loop {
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
                println!("Shutting down opentune-service; restoring default GPU fan policy.");
                let _ = opentune_lib::nvml_backend::set_fan_pct_or_auto(0, None);
                break;
            }
        }
    }
    Ok(())
}

#[cfg(not(windows))]
async fn run_pipe_server() -> Result<(), String> {
    Err("opentune-service named-pipe daemon is currently Windows-only.".to_string())
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|a| a == "--console") || cfg!(not(windows)) {
        if let Err(e) = run_pipe_server().await {
            eprintln!("error: {e}");
            std::process::exit(1);
        }
        return;
    }

    println!("Run with --console to start the foreground named-pipe daemon.");
    println!("Windows Service registration is planned for the installer build.");
    let _ = handle_request(ServiceRequest::Ping);
}
