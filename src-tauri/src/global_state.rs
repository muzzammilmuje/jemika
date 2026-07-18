use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct RecentVault {
    pub id: String,
    pub name: String,
    pub path: String,
    pub last_opened: String, // ISO8601 string
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct GlobalConfig {
    pub recent_vaults: Vec<RecentVault>,
    pub last_opened_vault_id: Option<String>,
    pub theme: String,
    pub window_width: f64,
    pub window_height: f64,
}

impl Default for GlobalConfig {
    fn default() -> Self {
        Self {
            recent_vaults: vec![],
            last_opened_vault_id: None,
            theme: "system".to_string(),
            window_width: 1200.0,
            window_height: 800.0,
        }
    }
}

pub fn get_config_path(app: &AppHandle) -> PathBuf {
    let mut path = app
        .path()
        .app_config_dir()
        .expect("Failed to get app config dir");
    fs::create_dir_all(&path).expect("Failed to create app config dir");
    path.push("config.json");
    path
}

pub fn load_global_config(app: &AppHandle) -> GlobalConfig {
    let path = get_config_path(app);
    if path.exists() {
        if let Ok(content) = fs::read_to_string(&path) {
            if let Ok(config) = serde_json::from_str(&content) {
                return config;
            }
        }
    }
    GlobalConfig::default()
}

pub fn save_global_config(app: &AppHandle, config: &GlobalConfig) -> Result<(), String> {
    let path = get_config_path(app);
    let content = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(path, content).map_err(|e| e.to_string())
}
