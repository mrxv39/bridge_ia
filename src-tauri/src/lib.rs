// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\lib.rs

mod agent_server;
mod clipboard_listener;

use std::env;
use std::fs;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const COMMAND_TIMEOUT_MS: u64 = 15_000;
const POLL_INTERVAL_MS: u64 = 100;

fn is_powershell_candidate(text: &str) -> bool {
    let lower = text.to_lowercase();

    let keywords = [
        "write-",
        "get-",
        "set-",
        "new-",
        "remove-",
        "start-",
        "stop-",
        "invoke-",
        "test-",
        "cd ",
        "ls ",
        "dir ",
    ];

    for k in keywords {
        if lower.contains(k) {
            return true;
        }
    }

    if text.contains("|") || text.contains(">") || text.contains("$") {
        return true;
    }

    false
}

fn build_temp_script_path() -> Result<std::path::PathBuf, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("No se pudo obtener tiempo del sistema: {error}"))?
        .as_millis();

    let pid = std::process::id();

    let mut temp_path = env::temp_dir();
    temp_path.push(format!("bridge_ia_{pid}_{now}.ps1"));

    Ok(temp_path)
}

fn normalize_output(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes)
        .replace("\r\n", "\n")
        .trim()
        .to_string()
}

#[tauri::command]
fn run_powershell(script: String) -> Result<(String, String, i32, u128), String> {
    let trimmed = script.trim();

    if trimmed.is_empty() {
        return Err("El comando PowerShell estÃ¡ vacÃ­o.".to_string());
    }

    let started_at = Instant::now();
    let temp_path = build_temp_script_path()?;

    let script_content = format!(
        "$ErrorActionPreference = 'Stop'\n\
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)\n\
[Console]::InputEncoding = $utf8NoBom\n\
[Console]::OutputEncoding = $utf8NoBom\n\
$OutputEncoding = $utf8NoBom\n\
{}\n",
        trimmed
    );

    fs::write(&temp_path, script_content)
        .map_err(|error| format!("No se pudo crear el script temporal: {error}"))?;

    let mut child = Command::new("powershell.exe")
        .args([
            "-NoLogo",
            "-NoProfile",
            "-ExecutionPolicy",
            "Bypass",
            "-OutputFormat",
            "Text",
            "-File",
        ])
        .arg(&temp_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("No se pudo ejecutar powershell.exe: {error}"))?;

    loop {
        match child.try_wait() {
            Ok(Some(_status)) => {
                let output = child
                    .wait_with_output()
                    .map_err(|error| format!("No se pudo leer la salida de powershell.exe: {error}"))?;

                let _ = fs::remove_file(&temp_path);

                let duration_ms = started_at.elapsed().as_millis();
                let stdout = normalize_output(&output.stdout);
                let stderr = normalize_output(&output.stderr);
                let exit_code = output.status.code().unwrap_or(-1);

                return Ok((stdout, stderr, exit_code, duration_ms));
            }
            Ok(None) => {
                if started_at.elapsed() >= Duration::from_millis(COMMAND_TIMEOUT_MS) {
                    let _ = child.kill();

                    let output = child
                        .wait_with_output()
                        .map_err(|error| format!("No se pudo finalizar powershell.exe tras timeout: {error}"))?;

                    let _ = fs::remove_file(&temp_path);

                    let duration_ms = started_at.elapsed().as_millis();
                    let stdout = normalize_output(&output.stdout);
                    let stderr_base = normalize_output(&output.stderr);
                    let timeout_message = format!(
                        "El comando excediÃ³ el tiempo mÃ¡ximo permitido de {} segundos y fue cancelado.",
                        COMMAND_TIMEOUT_MS / 1000
                    );

                    let stderr = if stderr_base.is_empty() {
                        timeout_message
                    } else {
                        format!("{stderr_base}\n{timeout_message}")
                    };

                    return Ok((stdout, stderr, -2, duration_ms));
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

#[tauri::command]
fn detect_powershell(text: String) -> bool {
    is_powershell_candidate(&text)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            clipboard_listener::start_clipboard_listener(app.handle().clone());
            agent_server::start_agent_server();
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            run_powershell,
            detect_powershell
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
