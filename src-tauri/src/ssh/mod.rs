use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SSHProfile {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_method: SSHAuthMethod,
    pub private_key_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum SSHAuthMethod {
    Password,
    PrivateKey,
    Agent,
}

fn profiles_path() -> PathBuf {
    let base = dirs::data_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("com.nexterm.app");
    std::fs::create_dir_all(&dir).ok();
    dir.join("ssh_profiles.json")
}

fn load_profiles_from_disk() -> HashMap<String, SSHProfile> {
    let path = profiles_path();
    match std::fs::read_to_string(&path) {
        Ok(data) => serde_json::from_str(&data).unwrap_or_default(),
        Err(_) => HashMap::new(),
    }
}

fn save_profiles_to_disk(profiles: &HashMap<String, SSHProfile>) {
    let path = profiles_path();
    if let Ok(data) = serde_json::to_string_pretty(profiles) {
        std::fs::write(&path, data).ok();
    }
}

pub struct SSHState {
    pub profiles: Arc<Mutex<HashMap<String, SSHProfile>>>,
}

impl SSHState {
    pub fn new() -> Self {
        let loaded = load_profiles_from_disk();
        Self {
            profiles: Arc::new(Mutex::new(loaded)),
        }
    }
}

#[tauri::command]
pub async fn ssh_save_profile(
    state: tauri::State<'_, SSHState>,
    profile: SSHProfile,
) -> Result<(), String> {
    let mut profiles = state.profiles.lock().await;
    profiles.insert(profile.id.clone(), profile);
    save_profiles_to_disk(&profiles);
    Ok(())
}

#[tauri::command]
pub async fn ssh_get_profiles(
    state: tauri::State<'_, SSHState>,
) -> Result<Vec<SSHProfile>, String> {
    let profiles = state.profiles.lock().await;
    Ok(profiles.values().cloned().collect())
}

#[tauri::command]
pub async fn ssh_delete_profile(
    state: tauri::State<'_, SSHState>,
    profile_id: String,
) -> Result<(), String> {
    let mut profiles = state.profiles.lock().await;
    profiles.remove(&profile_id);
    save_profiles_to_disk(&profiles);
    Ok(())
}

#[tauri::command]
pub fn ssh_import_config() -> Result<Vec<SSHProfile>, String> {
    let path = dirs::home_dir()
        .ok_or_else(|| "home directory not found".to_string())?
        .join(".ssh")
        .join("config");
    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("cannot read {}: {e}", path.display()))?;

    let mut profiles = Vec::new();
    let mut alias = String::new();
    let mut host = String::new();
    let mut user = String::new();
    let mut port: u16 = 22;
    let mut key: Option<String> = None;

    let flush = |profiles: &mut Vec<SSHProfile>, alias: &mut String, host: &mut String, user: &mut String, port: &mut u16, key: &mut Option<String>| {
        if alias.is_empty() || alias.contains('*') || alias.contains('?') {
            *alias = String::new();
            *host = String::new();
            *user = String::new();
            *port = 22;
            *key = None;
            return;
        }
        let hostname = if host.is_empty() { alias.clone() } else { host.clone() };
        profiles.push(SSHProfile {
            id: uuid::Uuid::new_v4().to_string(),
            name: alias.clone(),
            host: hostname,
            port: *port,
            username: if user.is_empty() { "root".to_string() } else { user.clone() },
            auth_method: if key.is_some() { SSHAuthMethod::PrivateKey } else { SSHAuthMethod::Agent },
            private_key_path: key.clone(),
        });
        *alias = String::new();
        *host = String::new();
        *user = String::new();
        *port = 22;
        *key = None;
    };

    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.split_whitespace();
        let key_name = parts.next().unwrap_or("").to_ascii_lowercase();
        let value = parts.collect::<Vec<_>>().join(" ");
        match key_name.as_str() {
            "host" => {
                flush(&mut profiles, &mut alias, &mut host, &mut user, &mut port, &mut key);
                alias = value.split_whitespace().next().unwrap_or("").to_string();
            }
            "hostname" => host = value,
            "user" => user = value,
            "port" => port = value.parse().unwrap_or(22),
            "identityfile" => key = Some(value),
            _ => {}
        }
    }
    flush(&mut profiles, &mut alias, &mut host, &mut user, &mut port, &mut key);
    Ok(profiles)
}
