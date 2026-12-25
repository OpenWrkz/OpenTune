use crate::nvml_backend::{ApplyResult, TuningRequest};
use serde::{Deserialize, Serialize};

pub const PIPE_NAME: &str = r"\\.\pipe\OpenTuneService";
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

    let mut file = OpenOptions::new()
        .read(true)
        .write(true)
        .open(PIPE_NAME)
        .map_err(|e| format!("service unavailable: {e}"))?;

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
