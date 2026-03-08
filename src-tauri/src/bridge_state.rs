use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};

#[derive(Clone)]
pub struct BridgeState {
    pub conversation_bridge_enabled: Arc<AtomicBool>,
}

impl Default for BridgeState {
    fn default() -> Self {
        Self {
            conversation_bridge_enabled: Arc::new(AtomicBool::new(false)),
        }
    }
}

impl BridgeState {
    pub fn is_conversation_bridge_enabled(&self) -> bool {
        self.conversation_bridge_enabled.load(Ordering::SeqCst)
    }

    pub fn set_conversation_bridge_enabled(&self, enabled: bool) {
        self.conversation_bridge_enabled
            .store(enabled, Ordering::SeqCst);
    }
}

#[tauri::command]
pub fn set_conversation_bridge_enabled(enabled: bool, state: tauri::State<'_, BridgeState>) {
    state.set_conversation_bridge_enabled(enabled);
}

#[tauri::command]
pub fn get_conversation_bridge_enabled(state: tauri::State<'_, BridgeState>) -> bool {
    state.is_conversation_bridge_enabled()
}
