// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\powershell_runner.rs

use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const COMMAND_TIMEOUT_MS: u64 = 15_000;
const POLL_INTERVAL_MS: u64 = 100;
const MAX_OUTPUT_BYTES: usize = 200_000;
const POWERSHELL_EXE: &str = "powershell.exe";

fn build_temp_script_path() -> Result<PathBuf, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("No se pudo obtener tiempo del sistema: {error}"))?
        .as_millis();

    let pid = std::process::id();

    let mut temp_path = env::temp_dir();
    temp_path.push(format!("bridge_ia_{pid}_{now}.ps1"));

    Ok(temp_path)
}

fn build_script_content(script_body: &str) -> String {
    format!(
        "$ErrorActionPreference = 'Stop'\n\
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)\n\
[Console]::InputEncoding = $utf8NoBom\n\
[Console]::OutputEncoding = $utf8NoBom\n\
$OutputEncoding = $utf8NoBom\n\
{}\n",
        script_body
    )
}

fn build_script_bytes_with_utf8_bom(script_content: &str) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(3 + script_content.len());
    bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    bytes.extend_from_slice(script_content.as_bytes());
    bytes
}

fn truncate_utf8_bytes(bytes: &[u8], max_bytes: usize) -> (String, bool) {
    if bytes.len() <= max_bytes {
        return (String::from_utf8_lossy(bytes).to_string(), false);
    }

    let mut end = max_bytes.min(bytes.len());

    while end > 0 && std::str::from_utf8(&bytes[..end]).is_err() {
        end -= 1;
    }

    let truncated = String::from_utf8_lossy(&bytes[..end]).to_string();
    (truncated, true)
}

fn normalize_output(bytes: &[u8], stream_name: &str) -> String {
    let (text, was_truncated) = truncate_utf8_bytes(bytes, MAX_OUTPUT_BYTES);

    let normalized = text.replace("\r\n", "\n").trim().to_string();

    if was_truncated {
        let notice = format!(
            "[{} truncado: salida recortada a {} bytes]",
            stream_name, MAX_OUTPUT_BYTES
        );

        if normalized.is_empty() {
            notice
        } else {
            format!("{normalized}\n\n{notice}")
        }
    } else {
        normalized
    }
}

fn timeout_message() -> String {
    format!(
        "El comando excedió el tiempo máximo permitido de {} segundos y fue cancelado.",
        COMMAND_TIMEOUT_MS / 1000
    )
}

fn empty_command_message() -> String {
    "El comando PowerShell está vacío.".to_string()
}

fn spawn_powershell(script_path: &PathBuf) -> Result<std::process::Child, String> {
    Command::new(POWERSHELL_EXE)
        .args([
            "-NoLogo",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-OutputFormat",
            "Text",
            "-File",
        ])
        .arg(script_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("No se pudo ejecutar powershell.exe: {error}"))
}

fn build_timeout_result(
    child: &mut std::process::Child,
    temp_path: &PathBuf,
    started_at: Instant,
) -> (String, String, i32, u128) {
    let _ = child.kill();
    let _ = child.wait();
    let _ = fs::remove_file(temp_path);

    let duration_ms = started_at.elapsed().as_millis();

    ("".to_string(), timeout_message(), -2, duration_ms)
}

fn build_success_result(
    child: std::process::Child,
    temp_path: &PathBuf,
    started_at: Instant,
) -> Result<(String, String, i32, u128), String> {
    let output = child
        .wait_with_output()
        .map_err(|error| format!("No se pudo leer la salida de powershell.exe: {error}"))?;

    let _ = fs::remove_file(temp_path);

    let duration_ms = started_at.elapsed().as_millis();
    let stdout = normalize_output(&output.stdout, "stdout");
    let stderr = normalize_output(&output.stderr, "stderr");
    let exit_code = output.status.code().unwrap_or(-1);

    Ok((stdout, stderr, exit_code, duration_ms))
}

#[tauri::command]
pub fn run_powershell(script: String) -> Result<(String, String, i32, u128), String> {
    let trimmed = script.trim();

    if trimmed.is_empty() {
        return Err(empty_command_message());
    }

    let started_at = Instant::now();
    let temp_path = build_temp_script_path()?;
    let script_content = build_script_content(trimmed);
    let script_bytes = build_script_bytes_with_utf8_bom(&script_content);

    fs::write(&temp_path, script_bytes)
        .map_err(|error| format!("No se pudo crear el script temporal: {error}"))?;

    let mut child = spawn_powershell(&temp_path)?;

    loop {
        match child.try_wait() {
            Ok(Some(_status)) => {
                return build_success_result(child, &temp_path, started_at);
            }
            Ok(None) => {
                if started_at.elapsed() >= Duration::from_millis(COMMAND_TIMEOUT_MS) {
                    return Ok(build_timeout_result(&mut child, &temp_path, started_at));
                }

                thread::sleep(Duration::from_millis(POLL_INTERVAL_MS));
            }
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_file(&temp_path);

                return Err(format!(
                    "No se pudo comprobar el estado de powershell.exe: {error}"
                ));
            }
        }
    }
}
