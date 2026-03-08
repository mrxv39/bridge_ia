// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\agent_server.rs

use std::process::{Command, Stdio};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::json;
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

use crate::bridge_state::BridgeState;

const AGENT_SERVER_ADDR: &str = "127.0.0.1:8765";
const POWERSHELL_TIMEOUT_SECS: u64 = 15;
const CHAT_URL: &str = "http://127.0.0.1:8765/chat";

#[derive(Debug, Deserialize)]
struct ExecuteRequest {
    tool: String,
    command: String,
}

#[derive(Debug, Serialize, Deserialize)]
struct ExecuteResponseBody {
    stdout: String,
    stderr: String,
    exit_code: i32,
    duration_ms: u128,
    truncated: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationBridgeResponse {
    ok: bool,
    reply: String,
    elapsed_ms: u128,
}

#[tauri::command]
pub fn send_conversation_bridge_message(
    text: String,
    bridge_state: tauri::State<'_, BridgeState>,
) -> Result<ConversationBridgeResponse, String> {
    ensure_conversation_bridge_enabled(
        bridge_state
            .conversation_bridge_enabled
            .load(Ordering::SeqCst),
    )?;

    let normalized = text.trim();
    if normalized.is_empty() {
        return Err("The text field is required.".to_string());
    }

    let started_at = Instant::now();

    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(POWERSHELL_TIMEOUT_SECS + 5))
        .build()
        .map_err(|error| format!("Failed to create HTTP client: {error}"))?;

    let http_response = client
        .post(CHAT_URL)
        .body(normalized.to_string())
        .send()
        .map_err(|error| format!("Failed to call agent server: {error}"))?;

    let status = http_response.status();
    let body_text = http_response
        .text()
        .map_err(|error| format!("Failed to read agent server response: {error}"))?;

    if !status.is_success() {
        return Err(format!(
            "Agent server returned HTTP {}: {}",
            status.as_u16(),
            body_text
        ));
    }

    let execute_response: ExecuteResponseBody = serde_json::from_str(&body_text)
        .map_err(|error| format!("Failed to parse agent server response: {error}"))?;

    let reply = build_reply_from_execution(&execute_response);

    Ok(ConversationBridgeResponse {
        ok: true,
        reply,
        elapsed_ms: started_at.elapsed().as_millis(),
    })
}

pub fn start_agent_server(conversation_bridge_enabled: Arc<AtomicBool>) {
    thread::spawn(move || {
        let server = match Server::http(AGENT_SERVER_ADDR) {
            Ok(server) => server,
            Err(error) => {
                eprintln!("Bridge IA agent server failed to start: {error}");
                return;
            }
        };

        println!("Bridge IA agent server running on http://{AGENT_SERVER_ADDR}");

        for request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().clone();

            if method == Method::Get && url == "/health" {
                let _ =
                    request.respond(Response::from_string("ok").with_status_code(StatusCode(200)));
                continue;
            }

            if method == Method::Post && url == "/run" {
                handle_run_request(request);
                continue;
            }

            if method == Method::Post && url == "/chat" {
                handle_chat_request(request, conversation_bridge_enabled.clone());
                continue;
            }

            if method == Method::Post && url == "/execute" {
                handle_execute_request(request, conversation_bridge_enabled.clone());
                continue;
            }

            let _ = request
                .respond(Response::from_string("Not found").with_status_code(StatusCode(404)));
        }
    });
}

fn handle_run_request(request: Request) {
    let (request, content) = match read_request_body_as_string(request) {
        Ok(value) => value,
        Err((request, response)) => {
            let _ = request.respond(response);
            return;
        }
    };

    let script = content.trim();
    if script.is_empty() {
        let _ = request.respond(json_response(
            StatusCode(400),
            &json!({
                "error": "empty_body",
                "message": "Request body is empty"
            }),
        ));
        return;
    }

    let body = run_powershell_with_timeout(script, Duration::from_secs(POWERSHELL_TIMEOUT_SECS));
    let _ = request.respond(json_response(StatusCode(200), &body));
}

fn handle_chat_request(request: Request, conversation_bridge_enabled: Arc<AtomicBool>) {
    if !conversation_bridge_enabled.load(Ordering::SeqCst) {
        let _ = request.respond(json_response(
            StatusCode(403),
            &json!({
                "error": "conversation_bridge_disabled"
            }),
        ));
        return;
    }

    let (request, content) = match read_request_body_as_string(request) {
        Ok(value) => value,
        Err((request, response)) => {
            let _ = request.respond(response);
            return;
        }
    };

    let user_text = content.trim();
    if user_text.is_empty() {
        let _ = request.respond(json_response(
            StatusCode(400),
            &json!({
                "error": "empty_prompt",
                "message": "Request body is empty"
            }),
        ));
        return;
    }

    let command = decide_command_from_prompt(user_text);
    let body = run_powershell_with_timeout(command, Duration::from_secs(POWERSHELL_TIMEOUT_SECS));
    let _ = request.respond(json_response(StatusCode(200), &body));
}

fn handle_execute_request(request: Request, conversation_bridge_enabled: Arc<AtomicBool>) {
    if !conversation_bridge_enabled.load(Ordering::SeqCst) {
        let _ = request.respond(json_response(
            StatusCode(403),
            &json!({
                "error": "conversation_bridge_disabled"
            }),
        ));
        return;
    }

    let (request, content) = match read_request_body_as_string(request) {
        Ok(value) => value,
        Err((request, response)) => {
            let _ = request.respond(response);
            return;
        }
    };

    let payload: ExecuteRequest = match serde_json::from_str(&content) {
        Ok(payload) => payload,
        Err(error) => {
            let _ = request.respond(json_response(
                StatusCode(400),
                &json!({
                    "error": "invalid_json",
                    "message": error.to_string()
                }),
            ));
            return;
        }
    };

    if payload.tool.trim() != "powershell" {
        let _ = request.respond(json_response(
            StatusCode(400),
            &json!({
                "error": "unsupported_tool",
                "message": "Only tool='powershell' is supported in v1"
            }),
        ));
        return;
    }

    let command = payload.command.trim();
    if command.is_empty() {
        let _ = request.respond(json_response(
            StatusCode(400),
            &json!({
                "error": "empty_command",
                "message": "The command field is required"
            }),
        ));
        return;
    }

    let body = run_powershell_with_timeout(command, Duration::from_secs(POWERSHELL_TIMEOUT_SECS));
    let _ = request.respond(json_response(StatusCode(200), &body));
}

fn read_request_body_as_string(
    mut request: Request,
) -> Result<(Request, String), (Request, Response<std::io::Cursor<Vec<u8>>>)> {
    let mut content = String::new();

    if let Err(error) = request.as_reader().read_to_string(&mut content) {
        return Err((
            request,
            json_response(
                StatusCode(400),
                &json!({
                    "error": "invalid_body",
                    "message": error.to_string()
                }),
            ),
        ));
    }

    Ok((request, content))
}

fn ensure_conversation_bridge_enabled(enabled: bool) -> Result<(), String> {
    if enabled {
        Ok(())
    } else {
        Err("Conversation bridge is disabled.".to_string())
    }
}

fn decide_command_from_prompt(user_text: &str) -> &'static str {
    let lowered = user_text.to_lowercase();

    if lowered.contains("fecha") || lowered.contains("hora") || lowered.contains("date") {
        "Get-Date"
    } else if lowered.contains("proceso")
        || lowered.contains("procesos")
        || lowered.contains("process")
    {
        "Get-Process"
    } else if lowered.contains("servicio")
        || lowered.contains("servicios")
        || lowered.contains("service")
    {
        "Get-Service"
    } else {
        "Get-Date"
    }
}

fn build_reply_from_execution(execute_response: &ExecuteResponseBody) -> String {
    if !execute_response.stdout.trim().is_empty() {
        execute_response.stdout.trim().to_string()
    } else if !execute_response.stderr.trim().is_empty() {
        execute_response.stderr.trim().to_string()
    } else {
        format!(
            "Command finished with exit code {} and no output.",
            execute_response.exit_code
        )
    }
}

fn run_powershell_with_timeout(script: &str, timeout: Duration) -> ExecuteResponseBody {
    let started_at = Instant::now();

    let mut child = match Command::new("powershell")
        .arg("-NoProfile")
        .arg("-ExecutionPolicy")
        .arg("Bypass")
        .arg("-Command")
        .arg(script)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => {
            return ExecuteResponseBody {
                stdout: String::new(),
                stderr: format!("Failed to execute PowerShell: {error}"),
                exit_code: 500,
                duration_ms: started_at.elapsed().as_millis(),
                truncated: false,
            };
        }
    };

    loop {
        match child.try_wait() {
            Ok(Some(status)) => match child.wait_with_output() {
                Ok(output) => {
                    return ExecuteResponseBody {
                        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
                        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
                        exit_code: status.code().unwrap_or(-1),
                        duration_ms: started_at.elapsed().as_millis(),
                        truncated: false,
                    };
                }
                Err(error) => {
                    return ExecuteResponseBody {
                        stdout: String::new(),
                        stderr: format!("Failed to collect PowerShell output: {error}"),
                        exit_code: 500,
                        duration_ms: started_at.elapsed().as_millis(),
                        truncated: false,
                    };
                }
            },
            Ok(None) => {
                if started_at.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();

                    return ExecuteResponseBody {
                        stdout: String::new(),
                        stderr: format!(
                            "The command exceeded the maximum allowed time of {} seconds and was terminated.",
                            timeout.as_secs()
                        ),
                        exit_code: -1,
                        duration_ms: started_at.elapsed().as_millis(),
                        truncated: false,
                    };
                }

                thread::sleep(Duration::from_millis(50));
            }
            Err(error) => {
                return ExecuteResponseBody {
                    stdout: String::new(),
                    stderr: format!("Failed while waiting for PowerShell process: {error}"),
                    exit_code: 500,
                    duration_ms: started_at.elapsed().as_millis(),
                    truncated: false,
                };
            }
        }
    }
}

fn json_response<T: Serialize>(status: StatusCode, body: &T) -> Response<std::io::Cursor<Vec<u8>>> {
    let json_bytes = match serde_json::to_vec(body) {
        Ok(json_bytes) => json_bytes,
        Err(error) => {
            let fallback = json!({
                "error": "serialization_failed",
                "message": error.to_string()
            });

            serde_json::to_vec(&fallback)
                .unwrap_or_else(|_| b"{\"error\":\"serialization_failed\"}".to_vec())
        }
    };

    let mut response = Response::from_data(json_bytes).with_status_code(status);

    if let Ok(header) = Header::from_bytes(
        &b"Content-Type"[..],
        &b"application/json; charset=utf-8"[..],
    ) {
        response = response.with_header(header);
    }

    response
}
