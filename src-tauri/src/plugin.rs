use std::fs;
use std::path::{Path, PathBuf};
use serde::{Deserialize, Serialize};
use tauri::Manager;
use uuid::Uuid;
use std::io::Read;

use crate::AppState;

#[derive(Serialize, Deserialize, Default)]
struct PluginsConfig {
    enabled: Vec<String>,
}

#[derive(Serialize, Deserialize)]
struct PluginManifest {
    id: String,
    version: String,
    main: String,
    permissions: Option<Vec<String>>,
    // Add other fields as needed for validation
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
    if plugin_id.contains("..") || plugin_id.contains("/") || plugin_id.contains("\\") {
        return Err("Invalid plugin ID".into());
    }
    
    let plugins_dir = get_plugins_dir(&state)?;
    let mut manifest_path = plugins_dir.join(&plugin_id).join("plugin.json");
    
    if !manifest_path.exists() {
        manifest_path = plugins_dir.join(&plugin_id).join("manifest.json");
    }
    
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
            continue;
        }
        let file_path = plugin_dir.join(filename);
        fs::write(file_path, content).map_err(|e| e.to_string())?;
    }
    
    Ok(())
}

fn copy_dir_all(src: impl AsRef<Path>, dst: impl AsRef<Path>) -> std::io::Result<()> {
    fs::create_dir_all(&dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let ty = entry.file_type()?;
        if ty.is_dir() {
            copy_dir_all(entry.path(), dst.as_ref().join(entry.file_name()))?;
        } else {
            fs::copy(entry.path(), dst.as_ref().join(entry.file_name()))?;
        }
    }
    Ok(())
}

fn validate_and_install_plugin(state: &tauri::State<AppState>, temp_dir: &Path) -> Result<String, String> {
    let mut manifest_path = temp_dir.join("plugin.json");
    if !manifest_path.exists() {
        manifest_path = temp_dir.join("manifest.json");
    }
    
    if !manifest_path.exists() {
        return Err("Missing plugin.json or manifest.json in the root directory".into());
    }
    
    let manifest_content = fs::read_to_string(&manifest_path).map_err(|e| format!("Failed to read manifest: {}", e))?;
    let manifest: PluginManifest = serde_json::from_str(&manifest_content).map_err(|e| format!("Invalid manifest JSON: {}", e))?;
    
    if manifest.id.is_empty() {
        return Err("Plugin ID cannot be empty".into());
    }
    
    let main_path = temp_dir.join(&manifest.main);
    if !main_path.exists() {
        return Err(format!("Entry file '{}' not found", manifest.main));
    }
    
    let plugins_dir = get_plugins_dir(state)?;
    let final_dir = plugins_dir.join(&manifest.id);
    
    if final_dir.exists() {
        return Err(format!("Plugin with ID '{}' is already installed. Uninstall it first to replace.", manifest.id));
    }
    
    copy_dir_all(temp_dir, &final_dir).map_err(|e| format!("Failed to copy files to final directory: {}", e))?;
    
    Ok(manifest.id)
}

#[tauri::command]
pub fn plugin_install_from_folder(state: tauri::State<AppState>, folder_path: String) -> Result<String, String> {
    let src_path = PathBuf::from(&folder_path);
    if !src_path.exists() || !src_path.is_dir() {
        return Err("Invalid source folder path".into());
    }
    
    let temp_id = Uuid::new_v4().to_string();
    let temp_dir = std::env::temp_dir().join("mujeos_plugin_install").join(&temp_id);
    
    fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
    
    // Copy to temp dir first
    if let Err(e) = copy_dir_all(&src_path, &temp_dir) {
        let _ = fs::remove_dir_all(&temp_dir);
        return Err(format!("Failed to copy from source folder: {}", e));
    }
    
    let result = validate_and_install_plugin(&state, &temp_dir);
    
    // Clean up temp dir
    let _ = fs::remove_dir_all(&temp_dir);
    
    result
}

#[tauri::command]
pub fn plugin_install_from_zip(state: tauri::State<AppState>, zip_path: String) -> Result<String, String> {
    let src_path = PathBuf::from(&zip_path);
    if !src_path.exists() || !src_path.is_file() {
        return Err("Invalid source zip path".into());
    }
    
    let temp_id = Uuid::new_v4().to_string();
    let temp_dir = std::env::temp_dir().join("mujeos_plugin_install").join(&temp_id);
    
    fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
    
    let file = fs::File::open(&src_path).map_err(|e| e.to_string())?;
    let mut archive = zip::ZipArchive::new(file).map_err(|e| format!("Failed to open zip: {}", e))?;
    
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        let outpath = match file.enclosed_name() {
            Some(path) => temp_dir.join(path),
            None => continue,
        };
        
        if (*file.name()).ends_with('/') {
            fs::create_dir_all(&outpath).map_err(|e| e.to_string())?;
        } else {
            if let Some(p) = outpath.parent() {
                if !p.exists() {
                    fs::create_dir_all(p).map_err(|e| e.to_string())?;
                }
            }
            let mut outfile = fs::File::create(&outpath).map_err(|e| e.to_string())?;
            std::io::copy(&mut file, &mut outfile).map_err(|e| e.to_string())?;
        }
    }
    
    // If the zip contains a single root folder, we need to point to it
    // Let's find where plugin.json is
    let mut actual_temp_dir = temp_dir.clone();
    if !temp_dir.join("plugin.json").exists() && !temp_dir.join("manifest.json").exists() {
        if let Ok(entries) = fs::read_dir(&temp_dir) {
            let mut dirs = Vec::new();
            for entry in entries.flatten() {
                if entry.file_type().unwrap().is_dir() {
                    dirs.push(entry.path());
                }
            }
            if dirs.len() == 1 {
                let subdir = &dirs[0];
                if subdir.join("plugin.json").exists() || subdir.join("manifest.json").exists() {
                    actual_temp_dir = subdir.clone();
                }
            }
        }
    }
    
    let result = validate_and_install_plugin(&state, &actual_temp_dir);
    
    // Clean up temp dir
    let _ = fs::remove_dir_all(&temp_dir);
    
    result
}
