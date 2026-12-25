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
