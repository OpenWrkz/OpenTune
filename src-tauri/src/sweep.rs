use crate::nvml_backend::{apply_tuning, query_gpus, reset_gpu, FanMode, TuningRequest};
use crate::safety::SafetyConfig;
use serde::{Deserialize, Serialize};
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SweepRequest {
    pub gpu_index: u32,
    pub ollama_endpoint: String,
    pub model: String,
    pub steps: usize,
    pub min_retention_pct: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SweepPoint {
    pub power_limit_w: f64,
    pub avg_power_w: f64,
    pub decode_tps: f64,
    pub prefill_tps: f64,
    pub ttft_ms: f64,
    pub joules_per_token: f64,
    pub retention_pct: f64,
    pub is_pareto: bool,
    pub is_winner: bool,
    pub applied_warning: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SweepResult {
    pub model: String,
    pub gpu_name: String,
    pub baseline_tps: f64,
    pub winner_power_w: Option<f64>,
    pub power_saved_pct: f64,
    pub points: Vec<SweepPoint>,
}

pub fn build_power_steps(default_w: f64, min_w: f64, steps: usize) -> Vec<f64> {
    let n = steps.clamp(2, 10);
    if default_w <= min_w + 1.0 {
        return vec![default_w.round()];
    }
    let mut out: Vec<f64> = Vec::with_capacity(n);
    for i in 0..n {
        let frac = i as f64 / (n - 1) as f64;
        let w = (default_w - frac * (default_w - min_w)).round();
        if out.last().map(|prev| (*prev - w).abs() > 0.5).unwrap_or(true) {
            out.push(w);
        }
    }
    out
}

/// Marks Pareto-optimal points (higher decode_tps, lower avg_power_w)
/// and picks the lowest-watt point meeting `min_retention_pct` of baseline t/s.
pub fn compute_pareto_and_pick(points: &mut [SweepPoint], min_retention_pct: f64) -> Option<f64> {
    if points.is_empty() {
        return None;
    }
    let baseline_tps = points
        .iter()
        .map(|p| p.decode_tps)
        .fold(0.0_f64, f64::max)
        .max(0.0001);

    for p in points.iter_mut() {
        p.retention_pct = (p.decode_tps / baseline_tps) * 100.0;
        p.is_pareto = false;
        p.is_winner = false;
    }

    let len = points.len();
    for i in 0..len {
        let pi = &points[i];
        let dominated = (0..len).any(|j| {
            if i == j {
                return false;
            }
            let pj = &points[j];
            let no_worse = pj.avg_power_w <= pi.avg_power_w && pj.decode_tps >= pi.decode_tps;
            let strictly_better = pj.avg_power_w < pi.avg_power_w || pj.decode_tps > pi.decode_tps;
            no_worse && strictly_better
        });
        points[i].is_pareto = !dominated;
    }

    let winner_idx = points
        .iter()
        .enumerate()
        .filter(|(_, p)| p.retention_pct >= min_retention_pct)
        .min_by(|(_, a), (_, b)| {
            a.avg_power_w
                .partial_cmp(&b.avg_power_w)
                .unwrap_or(std::cmp::Ordering::Equal)
        })
        .map(|(i, _)| i);

    if let Some(idx) = winner_idx {
        points[idx].is_winner = true;
        Some(points[idx].power_limit_w)
    } else {
        None
    }
}

#[derive(Deserialize)]
struct OllamaTagsResponse {
    models: Vec<OllamaModel>,
}

#[derive(Deserialize)]
struct OllamaModel {
    name: String,
}

#[derive(Deserialize)]
struct OllamaGenerateResponse {
    eval_count: Option<u64>,
    eval_duration: Option<u64>,
    prompt_eval_count: Option<u64>,
    prompt_eval_duration: Option<u64>,
}

pub async fn list_ollama_models(endpoint: &str) -> Result<Vec<String>, String> {
    let url = format!("{}/api/tags", endpoint.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| format!("http client error: {e}"))?;
    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("failed to reach Ollama at {url}: {e}"))?;
    let parsed: OllamaTagsResponse = resp
        .json()
        .await
        .map_err(|e| format!("invalid Ollama response: {e}"))?;
    Ok(parsed.models.into_iter().map(|m| m.name).collect())
}

const SWEEP_PROMPT: &str = "Explain how memory bandwidth limits autoregressive LLM token generation compared to prompt prefill compute. Keep the explanation concise and technical.";

pub async fn run_efficiency_sweep(
    req: SweepRequest,
    safety: &SafetyConfig,
) -> Result<SweepResult, String> {
    let gpus = query_gpus()?;
    let gpu = gpus
        .iter()
        .find(|g| g.index == req.gpu_index)
        .ok_or_else(|| format!("GPU {} not found", req.gpu_index))?
        .clone();

    let steps = build_power_steps(gpu.power_default_w, gpu.power_min_w, req.steps);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|e| format!("http client error: {e}"))?;
    let url = format!("{}/api/generate", req.ollama_endpoint.trim_end_matches('/'));

    let mut points = Vec::new();
    for pl in steps {
        let apply = apply_tuning(
            &TuningRequest {
                gpu_index: req.gpu_index,
                power_limit_w: Some(pl),
                max_gpu_clock_mhz: None,
                core_offset_mhz: 0,
                mem_offset_mhz: 0,
                fan_mode: FanMode::Auto,
            },
            safety,
        )?;
        let warning = if apply.warnings.is_empty() {
            None
        } else {
            Some(apply.warnings.join(" "))
        };

        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        let before = query_gpus()?.into_iter().find(|g| g.index == req.gpu_index);
        let t0 = Instant::now();

        let body = serde_json::json!({
            "model": req.model,
            "prompt": SWEEP_PROMPT,
            "stream": false,
            "options": { "num_predict": 160, "temperature": 0.0 }
        });
        let resp = client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Ollama generate failed at {pl}W: {e}"))?;
        let data: OllamaGenerateResponse = resp
            .json()
            .await
            .map_err(|e| format!("Invalid Ollama generate JSON: {e}"))?;

        let elapsed_s = t0.elapsed().as_secs_f64().max(0.001);
        let after = query_gpus()?.into_iter().find(|g| g.index == req.gpu_index);

        let eval_count = data.eval_count.unwrap_or(0) as f64;
        let eval_s = data.eval_duration.unwrap_or(1) as f64 / 1e9;
        let prefill_count = data.prompt_eval_count.unwrap_or(0) as f64;
        let prefill_s = data.prompt_eval_duration.unwrap_or(1) as f64 / 1e9;

        let decode_tps = if eval_s > 0.0 { eval_count / eval_s } else { 0.0 };
        let prefill_tps = if prefill_s > 0.0 {
            prefill_count / prefill_s
        } else {
            0.0
        };
        let ttft_ms = prefill_s * 1000.0;

        let (avg_power_w, joules_per_token) = match (
            before.as_ref().and_then(|b| b.total_energy_mj),
            after.as_ref().and_then(|a| a.total_energy_mj),
        ) {
            (Some(e0), Some(e1)) if e1 >= e0 => {
                let joules = (e1 - e0) as f64 / 1000.0;
                let avg_w = joules / elapsed_s;
                let jpt = if eval_count > 0.0 {
                    joules / eval_count
                } else {
                    0.0
                };
                (avg_w, jpt)
            }
            _ => {
                let avg_w = after.as_ref().map(|a| a.power_w).unwrap_or(pl);
                let jpt = if decode_tps > 0.0 {
                    avg_w / decode_tps
                } else {
                    0.0
                };
                (avg_w, jpt)
            }
        };

        points.push(SweepPoint {
            power_limit_w: pl,
            avg_power_w,
            decode_tps,
            prefill_tps,
            ttft_ms,
            joules_per_token,
            retention_pct: 100.0,
            is_pareto: false,
            is_winner: false,
            applied_warning: warning,
        });
    }

    let _ = reset_gpu(req.gpu_index);

    let baseline_power = points.first().map(|p| p.avg_power_w).unwrap_or(0.0);
    let baseline_tps = points.iter().map(|p| p.decode_tps).fold(0.0_f64, f64::max);
    let winner_power_w = compute_pareto_and_pick(&mut points, req.min_retention_pct);
    let winner_avg = points
        .iter()
        .find(|p| p.is_winner)
        .map(|p| p.avg_power_w)
        .unwrap_or(baseline_power);
    let power_saved_pct = if baseline_power > 0.0 {
        ((baseline_power - winner_avg) / baseline_power * 100.0).max(0.0)
    } else {
        0.0
    };

    Ok(SweepResult {
        model: req.model,
        gpu_name: gpu.name,
        baseline_tps,
        winner_power_w,
        power_saved_pct,
        points,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_monotonic_power_steps() {
        let s = build_power_steps(350.0, 200.0, 4);
        assert_eq!(s, vec![350.0, 300.0, 250.0, 200.0]);
    }

    #[test]
    fn picks_lowest_watt_winner_within_retention() {
        let mut pts = vec![
            SweepPoint {
                power_limit_w: 350.0,
                avg_power_w: 340.0,
                decode_tps: 40.0,
                prefill_tps: 900.0,
                ttft_ms: 40.0,
                joules_per_token: 8.5,
                retention_pct: 0.0,
                is_pareto: false,
                is_winner: false,
                applied_warning: None,
            },
            SweepPoint {
                power_limit_w: 280.0,
                avg_power_w: 265.0,
                decode_tps: 39.2,
                prefill_tps: 840.0,
                ttft_ms: 44.0,
                joules_per_token: 6.7,
                retention_pct: 0.0,
                is_pareto: false,
                is_winner: false,
                applied_warning: None,
            },
            SweepPoint {
                power_limit_w: 220.0,
                avg_power_w: 215.0,
                decode_tps: 34.0,
                prefill_tps: 650.0,
                ttft_ms: 58.0,
                joules_per_token: 6.3,
                retention_pct: 0.0,
                is_pareto: false,
                is_winner: false,
                applied_warning: None,
            },
        ];

        let winner = compute_pareto_and_pick(&mut pts, 97.0);
        assert_eq!(winner, Some(280.0));
        assert!(pts[1].is_winner);
        assert!(pts[0].is_pareto);
        assert!(pts[1].is_pareto);
        assert!(pts[2].is_pareto);
    }
}
