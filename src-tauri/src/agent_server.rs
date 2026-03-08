// C:\Users\Usuario\Desktop\proyectos\bridge_ia\src-tauri\src\agent_server.rs

use std::io::Read;
use std::process::Command;
use std::thread;

use tiny_http::{Method, Response, Server, StatusCode};

pub fn start_agent_server() {
    thread::spawn(|| {
        let server = match Server::http("127.0.0.1:8765") {
            Ok(server) => server,
            Err(error) => {
                eprintln!("Bridge IA agent server failed to start: {error}");
                return;
            }
        };

        println!("Bridge IA agent server running on http://127.0.0.1:8765");

        for mut request in server.incoming_requests() {
            let url = request.url().to_string();
            let method = request.method().clone();

            if method == Method::Post && url == "/run" {
                let mut content = String::new();

                if let Err(error) = request.as_reader().read_to_string(&mut content) {
                    let response = Response::from_string(format!("Failed to read request body: {error}"))
                        .with_status_code(StatusCode(400));
                    let _ = request.respond(response);
                    continue;
                }

                let script = content.trim();
                if script.is_empty() {
                    let response = Response::from_string("Request body is empty")
                        .with_status_code(StatusCode(400));
                    let _ = request.respond(response);
                    continue;
                }

                let output = match Command::new("powershell")
                    .arg("-NoProfile")
                    .arg("-ExecutionPolicy")
                    .arg("Bypass")
                    .arg("-Command")
                    .arg(script)
                    .output()
                {
                    Ok(output) => output,
                    Err(error) => {
                        let response = Response::from_string(format!("Failed to execute PowerShell: {error}"))
                            .with_status_code(StatusCode(500));
                        let _ = request.respond(response);
                        continue;
                    }
                };

                let stdout = String::from_utf8_lossy(&output.stdout);
                let stderr = String::from_utf8_lossy(&output.stderr);

                let body = format!(
                    "{{\"stdout\":{stdout:?},\"stderr\":{stderr:?},\"exit_code\":{}}}",
                    output.status.code().unwrap_or(-1)
                );

                let response = Response::from_string(body)
                    .with_status_code(StatusCode(200));

                let _ = request.respond(response);
            } else if method == Method::Get && url == "/health" {
                let response = Response::from_string("ok")
                    .with_status_code(StatusCode(200));
                let _ = request.respond(response);
            } else {
                let response = Response::from_string("Not found")
                    .with_status_code(StatusCode(404));
                let _ = request.respond(response);
            }
        }
    });
}