const SERVICE: &str = "nexterm";

fn entry(account: &str) -> Result<keyring::Entry, String> {
    if account.is_empty() || account.len() > 128 {
        return Err("invalid secret account".to_string());
    }
    keyring::Entry::new(SERVICE, account).map_err(|e| format!("keyring: {e}"))
}

#[tauri::command]
pub fn secret_set(account: String, secret: String) -> Result<(), String> {
    entry(&account)?.set_password(&secret).map_err(|e| format!("keyring set: {e}"))
}

#[tauri::command]
pub fn secret_get(account: String) -> Result<String, String> {
    entry(&account)?.get_password().map_err(|e| format!("keyring get: {e}"))
}

#[tauri::command]
pub fn secret_delete(account: String) -> Result<(), String> {
    entry(&account)?.delete_credential().map_err(|e| format!("keyring delete: {e}"))
}
