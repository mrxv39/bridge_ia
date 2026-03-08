// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\lib.rs

mod agent_server;
mod bridge_state;
mod clipboard_listener;
mod powershell_detector;
mod powershell_runner;

use agent_server::send_conversation_bridge_message;
use bridge_state::{get_conversation_bridge_enabled, set_conversation_bridge_enabled, BridgeState};
use powershell_detector::detect_powershell;
use powershell_runner::run_powershell;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let bridge_state = BridgeState::default();

    tauri::Builder::default()
        .manage(bridge_state.clone())
        .setup(move |app| {
            clipboard_listener::start_clipboard_listener(app.handle().clone());
            agent_server::start_agent_server(bridge_state.conversation_bridge_enabled.clone());
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            run_powershell,
            detect_powershell,
            set_conversation_bridge_enabled,
            get_conversation_bridge_enabled,
            send_conversation_bridge_message
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
