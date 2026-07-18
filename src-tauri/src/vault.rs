use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct VaultMetadata {
    pub vault_version: u32,
    pub id: String,
    pub created_at: String,
    pub app_version: String,
}

pub fn create_new_vault(path: &str, app_version: &str) -> Result<VaultMetadata, String> {
    let base_path = Path::new(path);
    if !base_path.exists() {
        fs::create_dir_all(base_path).map_err(|e| e.to_string())?;
    }

    let mujeos_dir = base_path.join(".mujeos");
    if mujeos_dir.exists() {
        return Err("Vault already exists in this directory".to_string());
    }

    fs::create_dir_all(&mujeos_dir).map_err(|e| e.to_string())?;

    // Scaffold default folders
    fs::create_dir_all(base_path.join("Notes")).map_err(|e| e.to_string())?;
    fs::create_dir_all(base_path.join("Papers")).map_err(|e| e.to_string())?;
    fs::create_dir_all(base_path.join("Projects")).map_err(|e| e.to_string())?;

    let metadata = VaultMetadata {
        vault_version: 1,
        id: Uuid::new_v4().to_string(),
        created_at: Utc::now().to_rfc3339(),
        app_version: app_version.to_string(),
    };

    let vault_json_path = mujeos_dir.join("vault.json");
    let content = serde_json::to_string_pretty(&metadata).map_err(|e| e.to_string())?;
    fs::write(vault_json_path, content).map_err(|e| e.to_string())?;

    // Placeholder for metadata.sqlite
    let sqlite_path = mujeos_dir.join("metadata.sqlite");
    fs::write(sqlite_path, "").map_err(|e| e.to_string())?;

    Ok(metadata)
}

pub fn open_vault(path: &str) -> Result<VaultMetadata, String> {
    let base_path = Path::new(path);
    if !base_path.exists() {
        return Err("Directory does not exist".to_string());
    }

    let vault_json_path = base_path.join(".mujeos").join("vault.json");
    if !vault_json_path.exists() {
        return Err("Not a valid MujeOS vault. Missing .mujeos/vault.json".to_string());
    }

    let content = fs::read_to_string(vault_json_path).map_err(|e| e.to_string())?;
    let metadata: VaultMetadata = serde_json::from_str(&content).map_err(|e| e.to_string())?;

    Ok(metadata)
}
