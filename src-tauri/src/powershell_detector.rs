// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\powershell_detector.rs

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

    for keyword in keywords {
        if lower.contains(keyword) {
            return true;
        }
    }

    if text.contains('|') || text.contains('>') || text.contains('$') {
        return true;
    }

    false
}

#[tauri::command]
pub fn detect_powershell(text: String) -> bool {
    is_powershell_candidate(&text)
}
