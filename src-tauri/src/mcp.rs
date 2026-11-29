use serde_json::{json, Value};
use std::io::{Read, Write};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

fn send_frame(stdin: &mut impl Write, value: &Value) -> Result<(), String> {
    let body = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    write!(stdin, "Content-Length: {}\r\n\r\n", body.len()).map_err(|e| e.to_string())?;
    stdin.write_all(&body).map_err(|e| e.to_string())?;
    stdin.flush().map_err(|e| e.to_string())?;
    Ok(())
}

fn read_frame(stdout: &mut impl Read) -> Result<Value, String> {
    let mut header = Vec::new();
    let mut byte = [0u8; 1];
    loop {
        if header.len() > 8192 {
            return Err("MCP header too large".to_string());
        }
        let n = stdout.read(&mut byte).map_err(|e| format!("MCP read: {e}"))?;
        if n == 0 {
            return Err("MCP server closed stdout".to_string());
        }
        header.push(byte[0]);
        if header.ends_with(b"\r\n\r\n") {
            break;
        }
    }
    let header_text = String::from_utf8_lossy(&header);
    let mut length = 0usize;
    for line in header_text.lines() {
        if let Some(rest) = line.to_ascii_lowercase().strip_prefix("content-length:") {
            length = rest.trim().parse().map_err(|_| "bad content-length".to_string())?;
        }
    }
    if length == 0 || length > 2_000_000 {
        return Err("MCP frame has no usable content-length".to_string());
    }
    let mut body = vec![0u8; length];
    stdout.read_exact(&mut body).map_err(|e| format!("MCP body: {e}"))?;
    serde_json::from_slice(&body).map_err(|e| format!("MCP json: {e}"))
}

/// Lists tools from a local stdio MCP server. `command` is run with `sh -c`.
#[tauri::command]
pub fn mcp_list_tools(command: String) -> Result<Vec<String>, String> {
    let command = command.trim().to_string();
    if command.is_empty() {
        return Err("MCP command is empty".to_string());
    }

    let mut child = Command::new("sh")
        .arg("-c")
        .arg(&command)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("failed to start MCP server: {e}"))?;

    let mut stdin = child.stdin.take().ok_or("no stdin")?;
    let mut stdout = child.stdout.take().ok_or("no stdout")?;

    send_frame(
        &mut stdin,
        &json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": { "name": "nexterm", "version": "1.6.0" }
            }
        }),
    )?;
    send_frame(
        &mut stdin,
        &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
    )?;
    send_frame(
        &mut stdin,
        &json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {} }),
    )?;

    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut found: Option<Value> = None;
        for _ in 0..8 {
            match read_frame(&mut stdout) {
                Ok(msg) => {
                    if msg.get("id").and_then(|v| v.as_i64()) == Some(2) {
                        found = Some(msg);
                        break;
                    }
                }
                Err(e) => {
                    let _ = tx.send(Err(e));
                    return;
                }
            }
        }
        let _ = tx.send(found.ok_or_else(|| "MCP server did not answer tools/list".to_string()));
    });

    let result = rx.recv_timeout(Duration::from_secs(8));
    let _ = child.kill();
    let _ = child.wait();

    let msg = match result {
        Ok(Ok(msg)) => msg,
        Ok(Err(e)) => return Err(e),
        Err(_) => return Err("MCP server timed out".to_string()),
    };

    if let Some(err) = msg.get("error") {
        return Err(format!("MCP error: {err}"));
    }

    let tools = msg["result"]["tools"].as_array().cloned().unwrap_or_default();
    let names = tools
        .iter()
        .filter_map(|t| t["name"].as_str().map(|s| s.to_string()))
        .collect();
    Ok(names)
}
