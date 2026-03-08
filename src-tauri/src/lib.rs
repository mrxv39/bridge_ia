// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\lib.rs

mod agent_server;
mod clipboard_listener;
mod powershell_detector;
mod powershell_runner;

use powershell_detector::detect_powershell;
use powershell_runner::run_powershell;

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
