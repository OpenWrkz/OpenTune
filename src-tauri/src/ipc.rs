use crate::nvml_backend::{self, ApplyResult, TuningRequest};
use crate::safety::CrashSentinel;
use serde::{Deserialize, Serialize};

pub const PIPE_NAME: &str = r"\\.\pipe\OpenTuneService";
/// Read and write data on the pipe, but not create instances of it. This is
/// exactly what the service grants to people signed in to the PC.
pub const PIPE_CLIENT_ACCESS: u32 = 0x0012_019B;
pub const MAX_IPC_MESSAGE_BYTES: usize = 64 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
pub enum ServiceRequest {
    Ping,
    ApplyTuning { req: TuningRequest },
    ResetGpu { gpu_index: u32 },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum ServiceResponse {
    Pong { version: String },
    Ok { result: ApplyResult },
    Error { message: String },
}

#[cfg(windows)]
pub fn send_service_request(req: &ServiceRequest) -> Result<ServiceResponse, String> {
    use std::fs::OpenOptions;
    use std::io::{Read, Write};
    use std::os::windows::fs::OpenOptionsExt;

    const ERROR_PIPE_BUSY: i32 = 231;
    let mut attempts = 0;
    let mut file = loop {
        match OpenOptions::new()
            .access_mode(PIPE_CLIENT_ACCESS)
            .open(PIPE_NAME)
        {
            Ok(file) => break file,
            // Another client got in first; the service opens a new instance at once.
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY) && attempts < 20 => {
                attempts += 1;
                std::thread::sleep(std::time::Duration::from_millis(25));
            }
            Err(e) => return Err(format!("service unavailable: {e}")),
        }
    };

    let payload = serde_json::to_vec(req).map_err(|e| format!("serialize ipc request: {e}"))?;
    if payload.len() > MAX_IPC_MESSAGE_BYTES {
        return Err("ipc request exceeds maximum message size".to_string());
    }
    file.write_all(&payload)
        .map_err(|e| format!("write ipc request: {e}"))?;
    file.flush()
        .map_err(|e| format!("flush ipc request: {e}"))?;

    let mut buf = vec![0u8; MAX_IPC_MESSAGE_BYTES];
    let n = file
        .read(&mut buf)
        .map_err(|e| format!("read ipc response: {e}"))?;
    if n == 0 {
        return Err("empty ipc response from service".to_string());
    }
    serde_json::from_slice(&buf[..n]).map_err(|e| format!("invalid ipc response: {e}"))
}

#[cfg(not(windows))]
pub fn send_service_request(_req: &ServiceRequest) -> Result<ServiceResponse, String> {
    Err("named-pipe service IPC is Windows-only".to_string())
}

pub fn is_service_running() -> bool {
    matches!(
        send_service_request(&ServiceRequest::Ping),
        Ok(ServiceResponse::Pong { .. })
    )
}

/// Apply settings through the background service when it is running, because it
/// has administrator rights. Otherwise write to the driver directly.
pub fn apply_tuning(req: &TuningRequest, label: &str) -> Result<ApplyResult, String> {
    match send_service_request(&ServiceRequest::ApplyTuning { req: req.clone() }) {
        Ok(ServiceResponse::Ok { result }) => return Ok(result),
        Ok(ServiceResponse::Error { message }) => return Err(message),
        _ => {}
    }
    apply_tuning_direct(req, label)
}

/// Write to the driver from this process, guarded by the crash sentinel.
pub fn apply_tuning_direct(req: &TuningRequest, label: &str) -> Result<ApplyResult, String> {
    let sentinel = CrashSentinel::default_location();
    sentinel.mark_pending(req.gpu_index, label)?;
    let result = nvml_backend::apply_tuning(req, &sentinel.load_config());
    // Reaching this line means the driver survived, whether or not it agreed.
    let _ = sentinel.confirm_stable();
    result
}

/// Return a GPU to driver defaults, through the service when it is running.
pub fn reset_gpu(gpu_index: u32) -> Result<ApplyResult, String> {
    match send_service_request(&ServiceRequest::ResetGpu { gpu_index }) {
        Ok(ServiceResponse::Ok { result }) => Ok(result),
        Ok(ServiceResponse::Error { message }) => Err(message),
        _ => nvml_backend::reset_gpu(gpu_index),
    }
}
