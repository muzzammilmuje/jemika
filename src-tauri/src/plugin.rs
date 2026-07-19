use std::fs;
use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::AppState;

#[derive(Serialize, Deserialize, Default)]
struct PluginsConfig {
    enabled: Vec<String>,
}

fn get_plugins_dir(state: &tauri::State<AppState>) -> Result<PathBuf, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let plugins_dir = db_lock.vault_path.join(".mujeos").join("plugins");
        
        if !plugins_dir.exists() {
            fs::create_dir_all(&plugins_dir).map_err(|e| format!("Failed to create plugins dir: {}", e))?;
        }
        
        Ok(plugins_dir)
    } else {
        Err("Vault not open".to_string())
    }
}

fn get_plugins_config_path(state: &tauri::State<AppState>) -> Result<PathBuf, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let config_dir = db_lock.vault_path.join(".mujeos");
        
        if !config_dir.exists() {
            fs::create_dir_all(&config_dir).map_err(|e| format!("Failed to create config dir: {}", e))?;
        }
        
        Ok(config_dir.join("plugins.json"))
    } else {
        Err("Vault not open".to_string())
    }
}

#[tauri::command]
pub fn plugin_list(state: tauri::State<AppState>) -> Result<Vec<String>, String> {
    let plugins_dir = get_plugins_dir(&state)?;
    let mut plugins = Vec::new();
    
    if let Ok(entries) = fs::read_dir(plugins_dir) {
        for entry in entries.flatten() {
            if entry.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                if let Some(name) = entry.file_name().to_str() {
                    plugins.push(name.to_string());
                }
            }
        }
    }
    
    Ok(plugins)
}

#[tauri::command]
pub fn plugin_get_enabled(state: tauri::State<AppState>) -> Result<Vec<String>, String> {
    let config_path = get_plugins_config_path(&state)?;
    if config_path.exists() {
        let content = fs::read_to_string(config_path).map_err(|e| e.to_string())?;
        let config: PluginsConfig = serde_json::from_str(&content).unwrap_or_default();
        return Ok(config.enabled);
    }
    Ok(vec![])
}

#[tauri::command]
pub fn plugin_enable(state: tauri::State<AppState>, plugin_id: String) -> Result<(), String> {
    let config_path = get_plugins_config_path(&state)?;
    let mut config: PluginsConfig = if config_path.exists() {
        let content = fs::read_to_string(&config_path).unwrap_or_else(|_| "{}".to_string());
        serde_json::from_str(&content).unwrap_or_default()
    } else {
        PluginsConfig::default()
    };
    
    if !config.enabled.contains(&plugin_id) {
        config.enabled.push(plugin_id);
        let content = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
        fs::write(config_path, content).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_disable(state: tauri::State<AppState>, plugin_id: String) -> Result<(), String> {
    let config_path = get_plugins_config_path(&state)?;
    if config_path.exists() {
        let content = fs::read_to_string(&config_path).unwrap_or_else(|_| "{}".to_string());
        let mut config: PluginsConfig = serde_json::from_str(&content).unwrap_or_default();
        
        config.enabled.retain(|id| id != &plugin_id);
        let content = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
        fs::write(config_path, content).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn plugin_read_manifest(state: tauri::State<AppState>, plugin_id: String) -> Result<String, String> {
    // Sanitize plugin_id to prevent directory traversal
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let manifest_path = plugins_dir.join(&plugin_id).join("manifest.json");
    
    fs::read_to_string(manifest_path).map_err(|e| format!("Manifest not found for {}: {}", plugin_id, e))
}

#[tauri::command]
pub fn plugin_read_entry(state: tauri::State<AppState>, plugin_id: String, main_file: String) -> Result<String, String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    if main_file.contains("..") || main_file.contains("/") || main_file.contains("\\") {
        return Err("Invalid main file".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let file_path = plugins_dir.join(&plugin_id).join(&main_file);
    
    fs::read_to_string(file_path).map_err(|e| format!("Failed to read plugin entry: {}", e))
}

#[tauri::command]
pub fn plugin_read_storage(state: tauri::State<AppState>, plugin_id: String) -> Result<String, String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let data_path = plugins_dir.join(&plugin_id).join("data.json");
    
    if data_path.exists() {
        fs::read_to_string(data_path).map_err(|e| e.to_string())
    } else {
        Ok("{}".to_string())
    }
}

#[tauri::command]
pub fn plugin_write_storage(state: tauri::State<AppState>, plugin_id: String, content: String) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let plugin_dir = plugins_dir.join(&plugin_id);
    
    if !plugin_dir.exists() {
        fs::create_dir_all(&plugin_dir).map_err(|e| e.to_string())?;
    }
    
    let data_path = plugin_dir.join("data.json");
    fs::write(data_path, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn plugin_remove(state: tauri::State<AppState>, plugin_id: String) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let plugin_dir = plugins_dir.join(&plugin_id);
    
    if plugin_dir.exists() {
        fs::remove_dir_all(plugin_dir).map_err(|e| e.to_string())?;
    }
    
    // Also disable it
    let _ = plugin_disable(state, plugin_id);
    
    Ok(())
}

#[tauri::command]
pub fn plugin_install_raw(state: tauri::State<AppState>, plugin_id: String, files: std::collections::HashMap<String, String>) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let plugin_dir = plugins_dir.join(&plugin_id);
    
    if !plugin_dir.exists() {
        fs::create_dir_all(&plugin_dir).map_err(|e| e.to_string())?;
    }
    
    for (filename, content) in files {
        if filename.contains("..") || filename.contains("/") || filename.contains("\\") {
            continue; // Skip invalid filenames
        }
        let file_path = plugin_dir.join(filename);
        fs::write(file_path, content).map_err(|e| e.to_string())?;
    }
    
    // Verify installation
    if !plugin_dir.join("manifest.json").exists() {
        let _ = fs::remove_dir_all(&plugin_dir);
        return Err("Plugin installation incomplete: missing manifest.json".into());
    }
    if !plugin_dir.join("main.js").exists() {
        let _ = fs::remove_dir_all(&plugin_dir);
        return Err("Plugin installation incomplete: missing main.js".into());
    }
    
    println!("--- PLUGIN SYSTEM LOG ---");
    println!("Plugin {} successfully installed at: {:?}", plugin_id, plugin_dir);
    println!("-------------------------");
    
    Ok(())
}
