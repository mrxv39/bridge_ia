// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\clipboard_listener.rs

use serde::Serialize;
use std::mem::zeroed;
use std::ptr::{null, null_mut};
use std::sync::OnceLock;
use tauri::{AppHandle, Emitter};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::DataExchange::{
    AddClipboardFormatListener, CloseClipboard, GetClipboardData, OpenClipboard,
};
use windows_sys::Win32::System::Memory::{GlobalLock, GlobalUnlock};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, PostQuitMessage,
    RegisterClassW, TranslateMessage, MSG, WM_CLIPBOARDUPDATE, WM_DESTROY, WNDCLASSW,
};

static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

const CF_UNICODETEXT: u32 = 13;

#[derive(Clone, Serialize)]
pub struct ClipboardPayload {
    pub text: String,
    pub length: usize,
}

pub fn start_clipboard_listener(app: AppHandle) {
    let _ = APP_HANDLE.set(app.clone());

    std::thread::spawn(move || unsafe {
        let class_name: Vec<u16> = "BridgeIAClipboardListener\0".encode_utf16().collect();

        let window_class = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(window_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: null_mut(),
            hIcon: null_mut(),
            hCursor: null_mut(),
            hbrBackground: null_mut(),
            lpszMenuName: null(),
            lpszClassName: class_name.as_ptr(),
        };

        let atom = RegisterClassW(&window_class);
        if atom == 0 {
            let _ = app.emit(
                "clipboard_error",
                "No se pudo registrar la clase de ventana del listener.",
            );
            return;
        }

        let hwnd = CreateWindowExW(
            0,
            class_name.as_ptr(),
            class_name.as_ptr(),
            0,
            0,
            0,
            0,
            0,
            null_mut(),
            null_mut(),
            null_mut(),
            null(),
        );

        if hwnd.is_null() {
            let _ = app.emit(
                "clipboard_error",
                "No se pudo crear la ventana oculta del listener.",
            );
            return;
        }

        let listener_result = AddClipboardFormatListener(hwnd);
        if listener_result == 0 {
            let _ = app.emit(
                "clipboard_error",
                "No se pudo registrar AddClipboardFormatListener.",
            );
            return;
        }

        let _ = app.emit("clipboard_status", "Listener de clipboard activo");

        let mut message: MSG = zeroed();

        loop {
            let result = GetMessageW(&mut message, null_mut(), 0, 0);

            if result == -1 {
                let _ = app.emit(
                    "clipboard_error",
                    "GetMessageW devolvió error en el listener.",
                );
                break;
            }

            if result == 0 {
                break;
            }

            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
    });
}

unsafe extern "system" fn window_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match message {
        WM_CLIPBOARDUPDATE => {
            if let Some(app) = APP_HANDLE.get() {
                match read_clipboard_text() {
                    Some(text) => {
                        let payload = ClipboardPayload {
                            length: text.len(),
                            text,
                        };
                        let _ = app.emit("clipboard_update", payload);
                    }
                    None => {
                        let _ = app.emit(
                            "clipboard_error",
                            "Cambio detectado, pero no se pudo leer texto Unicode del clipboard.",
                        );
                    }
                }
            }
            0
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, message, wparam, lparam),
    }
}

unsafe fn read_clipboard_text() -> Option<String> {
    if OpenClipboard(null_mut()) == 0 {
        return None;
    }

    let handle = GetClipboardData(CF_UNICODETEXT);
    if handle.is_null() {
        let _ = CloseClipboard();
        return None;
    }

    let locked = GlobalLock(handle) as *const u16;
    if locked.is_null() {
        let _ = CloseClipboard();
        return None;
    }

    let mut length = 0usize;
    loop {
        let ch = *locked.add(length);
        if ch == 0 {
            break;
        }
        length += 1;
    }

    let slice = std::slice::from_raw_parts(locked, length);
    let text = String::from_utf16_lossy(slice);

    let _ = GlobalUnlock(handle);
    let _ = CloseClipboard();

    Some(text)
}
