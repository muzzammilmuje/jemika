use std::fs;
use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Serialize, Deserialize, Default)]
struct PluginsConfig {
    enabled: Vec<String>,
}

fn get_plugins_dir(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    // In a real app this would use the vault path or app local data dir
    // For this implementation, we will use a `.zvault/plugins` directory in the current working directory or a predefined location.
    // Assuming vault is open, we should probably get it from global state, but for simplicity, let's assume it's in the app data dir.
    let app_dir = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    let plugins_dir = app_dir.join(".zvault").join("plugins");
    
    if !plugins_dir.exists() {
        fs::create_dir_all(&plugins_dir).map_err(|e| format!("Failed to create plugins dir: {}", e))?;
    }
    
    Ok(plugins_dir)
}

fn get_plugins_config_path(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    let app_dir = app_handle.path().app_data_dir().map_err(|e| e.to_string())?;
    let zvault_dir = app_dir.join(".zvault");
    if !zvault_dir.exists() {
        fs::create_dir_all(&zvault_dir).map_err(|e| format!("Failed to create .zvault dir: {}", e))?;
    }
    Ok(zvault_dir.join("plugins.json"))
}

#[tauri::command]
pub fn plugin_list(app_handle: tauri::AppHandle) -> Result<Vec<String>, String> {
    let plugins_dir = get_plugins_dir(&app_handle)?;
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
pub fn plugin_get_enabled(app_handle: tauri::AppHandle) -> Result<Vec<String>, String> {
    let config_path = get_plugins_config_path(&app_handle)?;
    if config_path.exists() {
        let content = fs::read_to_string(config_path).map_err(|e| e.to_string())?;
        let config: PluginsConfig = serde_json::from_str(&content).unwrap_or_default();
        return Ok(config.enabled);
    }
    Ok(vec![])
}

#[tauri::command]
pub fn plugin_enable(app_handle: tauri::AppHandle, plugin_id: String) -> Result<(), String> {
    let config_path = get_plugins_config_path(&app_handle)?;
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
pub fn plugin_disable(app_handle: tauri::AppHandle, plugin_id: String) -> Result<(), String> {
    let config_path = get_plugins_config_path(&app_handle)?;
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
pub fn plugin_read_manifest(app_handle: tauri::AppHandle, plugin_id: String) -> Result<String, String> {
    // Sanitize plugin_id to prevent directory traversal
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&app_handle)?;
    let manifest_path = plugins_dir.join(&plugin_id).join("manifest.json");
    
    fs::read_to_string(manifest_path).map_err(|e| format!("Manifest not found for {}: {}", plugin_id, e))
}

#[tauri::command]
pub fn plugin_get_entry_url(_app_handle: tauri::AppHandle, plugin_id: String, main_file: String) -> Result<String, String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    if main_file.contains("..") || main_file.contains("/") || main_file.contains("\\") {
        return Err("Invalid main file".into());
    }
    
    // In a real app we would use asset:// protocol to load the file securely.
    // For now, let's assume Vite serves from public dir for dev, or asset:// for prod
    // We'll just return a path relative to the dev server or local tauri server.
    // Since we put our built-in plugin in `public/plugins/`, the URL in dev is simply `/plugins/plugin-id/main.js`
    
    Ok(format!("/plugins/{}/{}", plugin_id, main_file))
}

#[tauri::command]
pub fn plugin_read_storage(app_handle: tauri::AppHandle, plugin_id: String) -> Result<String, String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&app_handle)?;
    let data_path = plugins_dir.join(&plugin_id).join("data.json");
    
    if data_path.exists() {
        fs::read_to_string(data_path).map_err(|e| e.to_string())
    } else {
        Ok("{}".to_string())
    }
}

#[tauri::command]
pub fn plugin_write_storage(app_handle: tauri::AppHandle, plugin_id: String, content: String) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&app_handle)?;
    let plugin_dir = plugins_dir.join(&plugin_id);
    
    if !plugin_dir.exists() {
        fs::create_dir_all(&plugin_dir).map_err(|e| e.to_string())?;
    }
    
    let data_path = plugin_dir.join("data.json");
    fs::write(data_path, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn plugin_remove(app_handle: tauri::AppHandle, plugin_id: String) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&app_handle)?;
    let plugin_dir = plugins_dir.join(&plugin_id);
    
    if plugin_dir.exists() {
        fs::remove_dir_all(plugin_dir).map_err(|e| e.to_string())?;
    }
    
    // Also disable it
    let _ = plugin_disable(app_handle, plugin_id);
    
    Ok(())
}

#[tauri::command]
pub fn plugin_install_raw(app_handle: tauri::AppHandle, plugin_id: String, files: std::collections::HashMap<String, String>) -> Result<(), String> {
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&app_handle)?;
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
    
    Ok(())
}
