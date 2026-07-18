pub mod db;
pub mod global_state;
pub mod indexer;
pub mod vault;
pub mod watcher;

use chrono::Utc;
use db::Database;
use global_state::{load_global_config, save_global_config, GlobalConfig, RecentVault};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use vault::{create_new_vault, open_vault, VaultMetadata};
use watcher::{start_watcher, VaultWatcher};

struct AppState {
    db: Mutex<Option<Arc<Mutex<Database>>>>,
    watcher: Mutex<Option<VaultWatcher>>,
}

fn initialize_vault_systems(app: &AppHandle, path_str: &str) -> Result<(), String> {
    let path = Path::new(path_str);
    let state = app.state::<AppState>();

    // Init Database
    let mut database = Database::init(path).map_err(|e| format!("Failed to init DB: {}", e))?;

    // Perform initial index
    indexer::perform_initial_index(app, path, &mut database)
        .map_err(|e| format!("Failed to index vault: {}", e))?;

    let db_arc = Arc::new(Mutex::new(database));

    // Start Watcher
    let watcher = start_watcher(path.to_path_buf(), db_arc.clone(), app.clone())
        .map_err(|e| format!("Failed to start watcher: {}", e))?;

    // Store in state
    *state.db.lock().unwrap() = Some(db_arc);
    *state.watcher.lock().unwrap() = Some(watcher);

    Ok(())
}

fn resolve_path(state: &tauri::State<AppState>, path: &str) -> Result<std::path::PathBuf, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let full_path = db_lock.vault_path.join(path);
        
        println!("--- PATH RESOLUTION LOG ---");
        println!("Vault Root Path: {:?}", db_lock.vault_path);
        println!("Stored/Input Path: {:?}", path);
        println!("Final Resolved Path: {:?}", full_path);
        println!("---------------------------");
        
        Ok(full_path)
    } else {
        Err("Database not initialized".to_string())
    }
}

#[tauri::command(rename = "vault.read")]
fn vault_read(state: tauri::State<AppState>, path: String) -> Result<String, String> {
    let full_path = resolve_path(&state, &path)?;
    fs::read_to_string(&full_path).map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.write")]
fn vault_write(state: tauri::State<AppState>, path: String, content: String) -> Result<(), String> {
    let full_path = resolve_path(&state, &path)?;
    fs::write(&full_path, content).map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.create_dir")]
fn vault_create_dir(state: tauri::State<AppState>, path: String) -> Result<(), String> {
    let full_path = resolve_path(&state, &path)?;
    fs::create_dir_all(&full_path).map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.create_file")]
fn vault_create_file(state: tauri::State<AppState>, path: String) -> Result<(), String> {
    let full_path = resolve_path(&state, &path)?;
    if full_path.exists() {
        return Err("File already exists".to_string());
    }
    fs::write(&full_path, "").map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.rename_path")]
fn vault_rename_path(state: tauri::State<AppState>, old_path: String, new_path: String) -> Result<(), String> {
    let old_full = resolve_path(&state, &old_path)?;
    let new_full = resolve_path(&state, &new_path)?;
    if new_full.exists() {
        return Err("Target path already exists".to_string());
    }
    fs::rename(&old_full, &new_full).map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.delete_path")]
fn vault_delete_path(state: tauri::State<AppState>, path: String, is_dir: bool) -> Result<(), String> {
    let full_path = resolve_path(&state, &path)?;
    if is_dir {
        fs::remove_dir_all(&full_path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(&full_path).map_err(|e| e.to_string())
    }
}

#[tauri::command(rename = "vault.check_exists")]
fn vault_check_exists(state: tauri::State<AppState>, path: String) -> Result<bool, String> {
    let full_path = resolve_path(&state, &path)?;
    Ok(full_path.exists())
}

#[tauri::command(rename = "app.get_global_config")]
fn app_get_global_config(app: AppHandle) -> GlobalConfig {
    load_global_config(&app)
}

#[tauri::command(rename = "app.update_config")]
fn app_update_config(app: AppHandle, config: GlobalConfig) -> Result<(), String> {
    save_global_config(&app, &config)
}


#[derive(serde::Serialize)]
struct VaultOpenResult {
    metadata: VaultMetadata,
    config: GlobalConfig,
}

#[tauri::command(rename = "vault.create")]
fn vault_create(app: AppHandle, path: String) -> Result<VaultOpenResult, String> {
    let version = app.package_info().version.to_string();
    let metadata = create_new_vault(&path, &version)?;

    initialize_vault_systems(&app, &path)?;

    let mut config = load_global_config(&app);
    let name = Path::new(&path)
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();

    let recent = RecentVault {
        id: metadata.id.clone(),
        name,
        path: path.clone(),
        last_opened: Utc::now().to_rfc3339(),
    };

    config.recent_vaults.insert(0, recent);
    config.last_opened_vault_id = Some(metadata.id.clone());
    save_global_config(&app, &config)?;

    Ok(VaultOpenResult { metadata, config })
}

#[tauri::command(rename = "vault.open")]
fn vault_open(app: AppHandle, path: String) -> Result<VaultOpenResult, String> {
    let metadata = open_vault(&path)?;

    initialize_vault_systems(&app, &path)?;

    let mut config = load_global_config(&app);
    let name = Path::new(&path)
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();

    config.recent_vaults.retain(|v| v.id != metadata.id);

    let recent = RecentVault {
        id: metadata.id.clone(),
        name,
        path: path.clone(),
        last_opened: Utc::now().to_rfc3339(),
    };

    config.recent_vaults.insert(0, recent);
    config.last_opened_vault_id = Some(metadata.id.clone());
    save_global_config(&app, &config)?;

    Ok(VaultOpenResult { metadata, config })
}

#[tauri::command(rename = "vault.rename_recent")]
fn vault_rename_recent(app: AppHandle, id: String, new_name: String) -> Result<GlobalConfig, String> {
    let mut config = load_global_config(&app);
    if let Some(vault) = config.recent_vaults.iter_mut().find(|v| v.id == id) {
        vault.name = new_name;
    }
    save_global_config(&app, &config)?;
    Ok(config)
}

#[tauri::command(rename = "vault.remove_recent")]
fn vault_remove_recent(app: AppHandle, id: String) -> Result<GlobalConfig, String> {
    let mut config = load_global_config(&app);
    config.recent_vaults.retain(|v| v.id != id);
    if config.last_opened_vault_id.as_ref() == Some(&id) {
        config.last_opened_vault_id = None;
    }
    save_global_config(&app, &config)?;
    Ok(config)
}

#[derive(serde::Serialize, Debug)]
pub struct FileNode {
    pub name: String,
    pub path: String,
    #[serde(rename = "type")]
    pub node_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<FileNode>>,
}

fn build_file_tree(files: Vec<(String, bool)>) -> Vec<FileNode> {
    #[derive(Debug)]
    enum Node {
        File(String),
        Directory(String, HashMap<String, Node>),
    }

    let mut root = HashMap::new();

    for (path, is_dir) in files {
        let parts: Vec<&str> = path.split(['/', '\\']).collect();
        if parts.is_empty() || parts[0].is_empty() {
            continue;
        }

        let mut current = &mut root;
        for (i, part) in parts.iter().enumerate() {
            let is_last = i == parts.len() - 1;

                if is_last && !is_dir {
                    current.insert(part.to_string(), Node::File(path.clone()));
                } else {
                    let entry = current
                        .entry(part.to_string())
                        .or_insert_with(|| Node::Directory(path.clone(), HashMap::new()));
                    match entry {
                        Node::Directory(_, children) => {
                            current = children;
                        }
                        Node::File(_) => {
                            break;
                        }
                    }
                }
            }
        }

    fn to_file_nodes(map: HashMap<String, Node>) -> Vec<FileNode> {
        let mut result = Vec::new();
        for (name, node) in map {
            match node {
                Node::File(path) => {
                    result.push(FileNode {
                        name,
                        path,
                        node_type: "file".to_string(),
                        children: None,
                    });
                }
                Node::Directory(path, children) => {
                    let mut sorted_children = to_file_nodes(children);
                    sorted_children.sort_by(|a, b| {
                        match (a.node_type.as_str(), b.node_type.as_str()) {
                            ("directory", "file") => std::cmp::Ordering::Less,
                            ("file", "directory") => std::cmp::Ordering::Greater,
                            _ => a.name.cmp(&b.name),
                        }
                    });
                    result.push(FileNode {
                        name,
                        path,
                        node_type: "directory".to_string(),
                        children: Some(sorted_children),
                    });
                }
            }
        }
        result.sort_by(|a, b| match (a.node_type.as_str(), b.node_type.as_str()) {
            ("directory", "file") => std::cmp::Ordering::Less,
            ("file", "directory") => std::cmp::Ordering::Greater,
            _ => a.name.cmp(&b.name),
        });
        result
    }

    to_file_nodes(root)
}

#[tauri::command(rename = "vault.get_files")]
fn vault_get_files(state: tauri::State<AppState>) -> Result<Vec<FileNode>, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut stmt = db_lock
            .conn
            .prepare("SELECT path, is_directory FROM files")
            .map_err(|e| e.to_string())?;

        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;

        let mut flat_files = Vec::new();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let path: String = row.get(0).map_err(|e| e.to_string())?;
            let is_dir: bool = row.get(1).map_err(|e| e.to_string())?;
            flat_files.push((path, is_dir));
        }

        return Ok(build_file_tree(flat_files));
    }
    Err("Database not initialized".to_string())
}

#[derive(serde::Serialize, Debug)]
pub struct FileMetadata {
    pub id: String,
    pub path: String,
    pub filename: String,
    pub extension: Option<String>,
    pub file_size: i64,
    pub created_at: Option<String>,
    pub modified_at: Option<String>,
    pub mime_type: Option<String>,
    pub is_hidden: bool,
    pub is_readonly: bool,
    pub is_directory: bool,
    pub tags: Option<String>,
    pub custom_metadata: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snippet: Option<String>,
}

#[tauri::command(rename = "vault.search")]
fn vault_search(state: tauri::State<AppState>, query: String) -> Result<Vec<FileMetadata>, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db_mutex) = db_arc {
        let db_lock = db_mutex.lock().unwrap();

        let mut results = Vec::new();

        if db_lock.fts_enabled {
            // FTS query parsing logic
            // E.g., convert "tag:abc" to "tags:abc" for FTS5
            let fts_query = query.replace("tag:", "tags:").replace("project:", "custom_metadata:project:");

            let fts_stmt = match db_lock.conn.prepare("
                SELECT f.id, f.path, f.filename, f.extension, f.file_size, f.created_at, f.modified_at, f.mime_type, f.is_hidden, f.is_readonly, f.is_directory, f.tags, f.custom_metadata,
                       snippet(file_search, 3, '<b>', '</b>', '...', 64) as snippet
                FROM file_search fs
                JOIN files f ON f.id = fs.id
                WHERE file_search MATCH ?1
                ORDER BY rank
                LIMIT 50
            ") {
                Ok(stmt) => Some(stmt),
                Err(_) => None,
            };

            if let Some(mut stmt) = fts_stmt {
                if let Ok(mut rows) = stmt.query(rusqlite::params![fts_query]) {
                    while let Some(row) = rows.next().unwrap_or(None) {
                        results.push(FileMetadata {
                            id: row.get(0).unwrap_or_default(),
                            path: row.get(1).unwrap_or_default(),
                            filename: row.get(2).unwrap_or_default(),
                            extension: row.get(3).unwrap_or_default(),
                            file_size: row.get(4).unwrap_or_default(),
                            created_at: row.get(5).unwrap_or_default(),
                            modified_at: row.get(6).unwrap_or_default(),
                            mime_type: row.get(7).unwrap_or_default(),
                            is_hidden: row.get(8).unwrap_or_default(),
                            is_readonly: row.get(9).unwrap_or_default(),
                            is_directory: row.get(10).unwrap_or_default(),
                            tags: row.get(11).unwrap_or_default(),
                            custom_metadata: row.get(12).unwrap_or_default(),
                            snippet: row.get(13).unwrap_or(None),
                        });
                    }
                    return Ok(results);
                }
            }
        }

        // Fallback to basic LIKE search
        let mut stmt = db_lock.conn.prepare("
            SELECT id, path, filename, extension, file_size, created_at, modified_at, mime_type, is_hidden, is_readonly, is_directory, tags, custom_metadata 
            FROM files 
            WHERE filename LIKE ?1 OR path LIKE ?1
            ORDER BY 
                CASE 
                    WHEN filename = ?2 THEN 1
                    WHEN filename LIKE ?3 THEN 2
                    WHEN filename LIKE ?1 THEN 3
                    ELSE 4
                END,
                is_directory DESC, filename ASC
            LIMIT 50
        ").map_err(|e| e.to_string())?;

        let q_contains = format!("%{}%", query);
        let q_exact = query.clone();
        let q_prefix = format!("{}%", query);

        let mut rows = stmt
            .query(rusqlite::params![q_contains, q_exact, q_prefix])
            .map_err(|e| e.to_string())?;

        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            results.push(FileMetadata {
                id: row.get(0).unwrap_or_default(),
                path: row.get(1).unwrap_or_default(),
                filename: row.get(2).unwrap_or_default(),
                extension: row.get(3).unwrap_or_default(),
                file_size: row.get(4).unwrap_or_default(),
                created_at: row.get(5).unwrap_or_default(),
                modified_at: row.get(6).unwrap_or_default(),
                mime_type: row.get(7).unwrap_or_default(),
                is_hidden: row.get(8).unwrap_or_default(),
                is_readonly: row.get(9).unwrap_or_default(),
                is_directory: row.get(10).unwrap_or_default(),
                tags: row.get(11).unwrap_or_default(),
                custom_metadata: row.get(12).unwrap_or_default(),
                snippet: None,
            });
        }
        return Ok(results);
    }
    Err("Database not initialized".to_string())
}

#[tauri::command(rename = "vault.get_metadata")]
fn vault_get_metadata(state: tauri::State<AppState>, path: String) -> Result<FileMetadata, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut stmt = db_lock.conn.prepare("
            SELECT id, path, filename, extension, file_size, created_at, modified_at, mime_type, is_hidden, is_readonly, is_directory, tags, custom_metadata 
            FROM files 
            WHERE path = ?1
        ").map_err(|e| e.to_string())?;

        let mut rows = stmt
            .query(rusqlite::params![path])
            .map_err(|e| e.to_string())?;

        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            return Ok(FileMetadata {
                id: row.get(0).unwrap_or_default(),
                path: row.get(1).unwrap_or_default(),
                filename: row.get(2).unwrap_or_default(),
                extension: row.get(3).unwrap_or_default(),
                file_size: row.get(4).unwrap_or_default(),
                created_at: row.get(5).unwrap_or_default(),
                modified_at: row.get(6).unwrap_or_default(),
                mime_type: row.get(7).unwrap_or_default(),
                is_hidden: row.get(8).unwrap_or_default(),
                is_readonly: row.get(9).unwrap_or_default(),
                is_directory: row.get(10).unwrap_or_default(),
                tags: row.get(11).unwrap_or_default(),
                custom_metadata: row.get(12).unwrap_or_default(),
                snippet: None,
            });
        }
        return Err("File not found in index".to_string());
    }
    Err("Database not initialized".to_string())
}

#[tauri::command(rename = "vault.get_file")]
fn vault_get_file(state: tauri::State<AppState>, path: String) -> Result<Vec<u8>, String> {
    let full_path = resolve_path(&state, &path)?;
    fs::read(&full_path).map_err(|e| e.to_string())
}

#[tauri::command(rename = "vault.update_file_tags")]
fn vault_update_file_tags(state: tauri::State<AppState>, path: String, tags: String) -> Result<(), String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        db_lock.conn.execute(
            "UPDATE files SET tags = ?1 WHERE path = ?2",
            rusqlite::params![tags, path],
        ).map_err(|e| e.to_string())?;

        if db_lock.fts_enabled {
            let _ = db_lock.conn.execute(
                "UPDATE file_search SET tags = ?1 WHERE path = ?2",
                rusqlite::params![tags, path],
            );
        }

        return Ok(());
    }
    Err("Database not initialized".to_string())
}

#[tauri::command(rename = "vault.update_file_metadata")]
fn vault_update_file_metadata(state: tauri::State<AppState>, path: String, metadata: String) -> Result<(), String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        db_lock.conn.execute(
            "UPDATE files SET custom_metadata = ?1 WHERE path = ?2",
            rusqlite::params![metadata, path],
        ).map_err(|e| e.to_string())?;

        if db_lock.fts_enabled {
            let serialized = crate::indexer::serialize_metadata(&metadata);
            let _ = db_lock.conn.execute(
                "UPDATE file_search SET custom_metadata = ?1 WHERE path = ?2",
                rusqlite::params![serialized, path],
            );
        }

        return Ok(());
    }
    Err("Database not initialized".to_string())
}

#[tauri::command(rename = "vault.reindex")]
fn vault_reindex(
    app: AppHandle,
    state: tauri::State<AppState>,
    path: String,
) -> Result<(), String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db_arc) = db_arc {
        let mut db = db_arc.lock().unwrap();
        if db.fts_enabled {
            let _ = db.conn.execute("DELETE FROM file_search", []);
        }
        indexer::perform_initial_index(&app, Path::new(&path), &mut db)
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    Err("Database not initialized".to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            db: Mutex::new(None),
            watcher: Mutex::new(None),
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            vault_read,
            vault_write,
            vault_create_dir,
            vault_create_file,
            vault_rename_path,
            vault_delete_path,
            vault_check_exists,
            app_get_global_config,
            vault_create,
            vault_open,
            vault_get_files,
            vault_search,
            vault_get_metadata,
            vault_get_file,
            vault_reindex,
            app_update_config,
            vault_rename_recent,
            vault_remove_recent,
            vault_update_file_tags,
            vault_update_file_metadata
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
