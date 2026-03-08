// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\lib.rs

mod agent_server;
mod clipboard_listener;

use std::env;
use std::fs;
use std::process::Command;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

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

    let output_result = Command::new("powershell.exe")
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
        .output();

    let _ = fs::remove_file(&temp_path);

    let output = output_result
        .map_err(|error| format!("No se pudo ejecutar powershell.exe: {error}"))?;

    let duration_ms = started_at.elapsed().as_millis();

    let stdout = String::from_utf8_lossy(&output.stdout)
        .replace("\r\n", "\n")
        .trim()
        .to_string();

    let stderr = String::from_utf8_lossy(&output.stderr)
        .replace("\r\n", "\n")
        .trim()
        .to_string();

    let exit_code = output.status.code().unwrap_or(-1);

    Ok((stdout, stderr, exit_code, duration_ms))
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
