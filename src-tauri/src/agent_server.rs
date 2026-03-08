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
use tiny_http::{Header, Method, Response, Server, StatusCode};

const AGENT_SERVER_ADDR: &str = "127.0.0.1:8765";
const POWERSHELL_TIMEOUT_SECS: u64 = 15;

#[derive(Debug, Deserialize)]
struct ExecuteRequest {
    tool: String,
    command: String,
}

#[derive(Debug, Serialize)]
struct ExecuteResponseBody {
    stdout: String,
    stderr: String,
    exit_code: i32,
    duration_ms: u128,
    truncated: bool,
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

        for mut request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().clone();

            if method == Method::Get && url == "/health" {
                let response = Response::from_string("ok").with_status_code(StatusCode(200));
                let _ = request.respond(response);
                continue;
            }

            if method == Method::Post && url == "/run" {
                let mut content = String::new();

                if let Err(error) = request.as_reader().read_to_string(&mut content) {
                    let response = json_response(
                        StatusCode(400),
                        &json!({
                            "error": "invalid_body",
                            "message": error.to_string()
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let script = content.trim();
                if script.is_empty() {
                    let response = json_response(
                        StatusCode(400),
                        &json!({
                            "error": "empty_body",
                            "message": "Request body is empty"
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let body =
                    run_powershell_with_timeout(script, Duration::from_secs(POWERSHELL_TIMEOUT_SECS));

                let response = json_response(StatusCode(200), &body);
                let _ = request.respond(response);
                continue;
            }

            if method == Method::Post && url == "/execute" {
                if !conversation_bridge_enabled.load(Ordering::SeqCst) {
                    let response = json_response(
                        StatusCode(403),
                        &json!({
                            "error": "conversation_bridge_disabled"
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let mut content = String::new();

                if let Err(error) = request.as_reader().read_to_string(&mut content) {
                    let response = json_response(
                        StatusCode(400),
                        &json!({
                            "error": "invalid_body",
                            "message": error.to_string()
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let payload: ExecuteRequest = match serde_json::from_str(&content) {
                    Ok(payload) => payload,
                    Err(error) => {
                        let response = json_response(
                            StatusCode(400),
                            &json!({
                                "error": "invalid_json",
                                "message": error.to_string()
                            }),
                        );
                        let _ = request.respond(response);
                        continue;
                    }
                };

                if payload.tool.trim() != "powershell" {
                    let response = json_response(
                        StatusCode(400),
                        &json!({
                            "error": "unsupported_tool",
                            "message": "Only tool='powershell' is supported in v1"
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let command = payload.command.trim();
                if command.is_empty() {
                    let response = json_response(
                        StatusCode(400),
                        &json!({
                            "error": "empty_command",
                            "message": "The command field is required"
                        }),
                    );
                    let _ = request.respond(response);
                    continue;
                }

                let body =
                    run_powershell_with_timeout(command, Duration::from_secs(POWERSHELL_TIMEOUT_SECS));

                let response = json_response(StatusCode(200), &body);
                let _ = request.respond(response);
                continue;
            }

            let response = Response::from_string("Not found").with_status_code(StatusCode(404));
            let _ = request.respond(response);
        }
    });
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

            serde_json::to_vec(&fallback).unwrap_or_else(|_| b"{\"error\":\"serialization_failed\"}".to_vec())
        }
    };

    let mut response = Response::from_data(json_bytes).with_status_code(status);

    if let Ok(header) =
        Header::from_bytes(&b"Content-Type"[..], &b"application/json; charset=utf-8"[..])
    {
        response = response.with_header(header);
    }

    response
}
