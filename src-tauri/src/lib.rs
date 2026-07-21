pub mod db;
pub mod file_stream;
pub mod global_state;
pub mod indexer;
pub mod parser;
pub mod resolver;
pub mod vault;
pub mod watcher;
pub mod plugin;
pub mod reconciliation;
pub mod embedding_storage;

use chrono::Utc;
use db::Database;
use global_state::{load_global_config, save_global_config, GlobalConfig, RecentVault};
use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::{Arc, Mutex};
use regex::Regex;
use tauri::{AppHandle, Emitter, Manager};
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

    if database.needs_reindex {
        if database.fts_enabled {
            let _ = database.conn.execute("DELETE FROM file_search", []);
        }
        database.needs_reindex = false; // Reset flag after handling
    }

    let db_arc = Arc::new(Mutex::new(database));

    // Reconcile and Index in background so we don't block the UI
    let app_clone = app.clone();
    let db_clone = db_arc.clone();
    let path_buf = path.to_path_buf();
    tauri::async_runtime::spawn(async move {
        if let Ok(mut db_lock) = db_clone.lock() {
            // Safe Failover: Coba lakukan rekonsiliasi. Jika gagal, log error, app tetap jalan!
            match reconciliation::reconcile_vault(&mut db_lock.conn, &path_buf) {
                Ok((added, deleted, modified)) => {
                    let total_changes = added.len() + deleted.len() + modified.len();
                    if total_changes > 0 {
                        println!("Vault reconciled successfully. Added: {}, Deleted: {}, Modified: {}", added.len(), deleted.len(), modified.len());
                        // Emit event to StartupReconciler.ts (UI)
                        let _ = app_clone.emit("vault:reconcile-complete", (added.len(), deleted.len(), modified.len()));
                    } else {
                        // Jika fingerprints.json kosong (First-run), reconcile_vault menganggap semua file "Added".
                        // Namun jika vault-nya yang kosong, jalankan fallback:
                        if !path_buf.join(".zeevault/fingerprints.json").exists() {
                            if let Err(e) = indexer::perform_initial_index(&app_clone, &path_buf, &mut db_lock) {
                                eprintln!("Failed to perform initial index: {}", e);
                            }
                        }
                    }
                }
                Err(e) => {
                    eprintln!("WARNING: Reconciler failed to execute: {}. Booting safely with previous index.", e);
                }
            }
        }
    });

    // Start Watcher
    let watcher = start_watcher(path.to_path_buf(), db_arc.clone(), app.clone())
        .map_err(|e| format!("Failed to start watcher: {}", e))?;

    // Store in state
    *state.db.lock().unwrap() = Some(db_arc);
    *state.watcher.lock().unwrap() = Some(watcher);

    Ok(())
}

pub fn resolve_path(state: &tauri::State<AppState>, path: &str) -> Result<std::path::PathBuf, String> {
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
    fs::rename(&old_full, &new_full).map_err(|e| e.to_string())?;

    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let mut db_lock = db.lock().unwrap();
        let vault_root = db_lock.vault_path.clone();
        
        if let Ok(tx) = db_lock.conn.transaction() {
            let old_no_ext = std::path::Path::new(&old_path).file_stem().unwrap_or_default().to_string_lossy().to_string();
            let new_no_ext = std::path::Path::new(&new_path).file_stem().unwrap_or_default().to_string_lossy().to_string();

            // Find files that link to the old path and update their markdown content
            let mut linking_files = Vec::new();
            {
                let mut stmt_links = tx.prepare("SELECT source_path FROM file_links WHERE target_path = ?1 OR target_title = ?2").unwrap();
                let mut rows = stmt_links.query(rusqlite::params![old_path, old_no_ext]).unwrap();
                while let Ok(Some(row)) = rows.next() {
                    let source: String = row.get(0).unwrap();
                    linking_files.push(source);
                }
            }
            linking_files.sort();
            linking_files.dedup();

            for source in linking_files {
                let full_source = vault_root.join(&source);
                if let Ok(content) = fs::read_to_string(&full_source) {
                    let to_replace = format!("[[{}]]", old_no_ext);
                    let replacement = format!("[[{}]]", new_no_ext);
                    if content.contains(&to_replace) {
                        let new_content = content.replace(&to_replace, &replacement);
                        let _ = fs::write(&full_source, new_content);
                    }
                }
            }

            let _ = tx.commit();
        };
    }

    Ok(())
}

#[tauri::command(rename = "vault.delete_path")]
fn vault_delete_path(state: tauri::State<AppState>, path: String, is_dir: bool) -> Result<(), String> {
    let full_path = resolve_path(&state, &path)?;
    
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let mut db_lock = db.lock().unwrap();
        let vault_root = db_lock.vault_path.clone();
        let trash_dir = vault_root.join(".trash");
        
        if !trash_dir.exists() {
            fs::create_dir_all(&trash_dir).map_err(|e| e.to_string())?;
        }

        let file_name = full_path.file_name().unwrap_or_default().to_string_lossy().to_string();
        let mut dest_path = trash_dir.join(&file_name);
        
        if dest_path.exists() {
            let timestamp = chrono::Utc::now().timestamp();
            let stem = full_path.file_stem().unwrap_or_default().to_string_lossy();
            let ext = full_path.extension().map(|e| e.to_string_lossy().to_string());
            let new_name = if let Some(e) = ext {
                format!("{}_{}.{}", stem, timestamp, e)
            } else {
                format!("{}_{}", stem, timestamp)
            };
            dest_path = trash_dir.join(new_name);
        }

        fs::rename(&full_path, &dest_path).map_err(|e| e.to_string())?;

        // Cleanup file_links to prevent orphans and broken links
        let old_no_ext = std::path::Path::new(&path).file_stem().unwrap_or_default().to_string_lossy().to_string();
        
        if let Ok(tx) = db_lock.conn.transaction() {
            if is_dir {
                let dir_pattern = format!("{}/%", path);
                let _ = tx.execute("DELETE FROM file_links WHERE source_path LIKE ?1 OR target_path LIKE ?1", rusqlite::params![dir_pattern]);
            }
            let _ = tx.execute("DELETE FROM file_links WHERE source_path = ?1 OR target_path = ?1", rusqlite::params![path]);
            let _ = tx.execute("DELETE FROM file_links WHERE target_path = ?1", rusqlite::params![old_no_ext]);
            let _ = tx.commit();
        };
    } else {
        return Err("Database not initialized".to_string());
    }

    Ok(())
}

#[tauri::command(rename = "vault.check_exists")]
fn vault_check_exists(state: tauri::State<AppState>, path: String) -> Result<bool, String> {
    let full_path = resolve_path(&state, &path)?;
    Ok(full_path.exists())
}

#[tauri::command(rename = "vault.duplicate_note")]
fn vault_duplicate_note(state: tauri::State<AppState>, path: String) -> Result<FileMetadata, String> {
    let full_path = resolve_path(&state, &path)?;
    if !full_path.exists() {
        return Err("Source file does not exist".to_string());
    }

    let file_stem = full_path.file_stem().unwrap_or_default().to_string_lossy();
    let ext = full_path.extension().unwrap_or_default().to_string_lossy();
    let parent = full_path.parent().unwrap_or(Path::new(""));
    
    let mut i = 1;
    let mut new_path_buf;
    let mut new_filename;
    loop {
        new_filename = if ext.is_empty() {
            format!("{} {}", file_stem, i)
        } else {
            format!("{} {}.{}", file_stem, i, ext)
        };
        new_path_buf = parent.join(&new_filename);
        if !new_path_buf.exists() {
            break;
        }
        i += 1;
    }

    fs::copy(&full_path, &new_path_buf).map_err(|e| e.to_string())?;

    let db_arc = state.db.lock().unwrap().clone();
    let mut new_relative_path = String::new();
    
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        if let Ok(rel_path) = new_path_buf.strip_prefix(&db_lock.vault_path) {
            new_relative_path = rel_path.to_string_lossy().replace("\\", "/");
        } else {
            new_relative_path = new_filename.clone();
        }
    }

    Ok(FileMetadata {
        id: "".to_string(), // Frontend fetchFiles will resolve real ID after watcher indexes it
        path: new_relative_path,
        filename: new_filename,
        extension: if ext.is_empty() { None } else { Some(ext.to_string()) },
        file_size: 0,
        created_at: None,
        modified_at: None,
        mime_type: None,
        is_hidden: false,
        is_readonly: false,
        is_directory: false,
        tags: None,
        custom_metadata: None,
        word_count: Some(0),
        reading_time: Some(0),
        link_count: Some(0),
        snippet: None,
    })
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
    pub word_count: Option<i32>,
    pub reading_time: Option<i32>,
    pub link_count: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub snippet: Option<String>,
}

#[derive(serde::Deserialize, Debug)]
pub struct SearchFilters {
    pub tags: Option<Vec<String>>,
    pub folders: Option<Vec<String>>,
    pub metadata: Option<std::collections::HashMap<String, String>>,
}

#[derive(serde::Deserialize, Debug)]
pub struct SearchPagination {
    pub limit: Option<i32>,
    pub offset: Option<i32>,
}

#[derive(serde::Deserialize, Debug)]
pub struct SearchQuery {
    pub text: Option<String>,
    pub filters: Option<SearchFilters>,
    pub pagination: Option<SearchPagination>,
    pub sorting: Option<String>,
}

#[tauri::command(rename = "vault.search")]
fn vault_search(state: tauri::State<AppState>, query: SearchQuery) -> Result<Vec<FileMetadata>, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db_mutex) = db_arc {
        let db_lock = db_mutex.lock().unwrap();

        let mut results = Vec::new();
        let limit = query.pagination.as_ref().and_then(|p| p.limit).unwrap_or(50);
        let offset = query.pagination.as_ref().and_then(|p| p.offset).unwrap_or(0);

        if db_lock.fts_enabled {
            let mut fts_parts = Vec::new();

            if let Some(text) = &query.text {
                if !text.trim().is_empty() {
                    let words: Vec<String> = text.trim().split_whitespace().map(|w| format!("\"{}*\"", w)).collect();
                    fts_parts.push(format!("({})", words.join(" ")));
                }
            }

            if let Some(filters) = &query.filters {
                if let Some(tags) = &filters.tags {
                    if !tags.is_empty() {
                        let tag_str = tags.iter().map(|t| format!("\"{}\"", t)).collect::<Vec<_>>().join(" OR ");
                        fts_parts.push(format!("tags:({})", tag_str));
                    }
                }
                if let Some(folders) = &filters.folders {
                    if !folders.is_empty() {
                        let folder_str = folders.iter().map(|f| format!("\"{}*\"", f)).collect::<Vec<_>>().join(" OR ");
                        fts_parts.push(format!("path:({})", folder_str));
                    }
                }
                if let Some(metadata) = &filters.metadata {
                    if !metadata.is_empty() {
                        let mut meta_parts = Vec::new();
                        for (k, v) in metadata {
                            meta_parts.push(format!("custom_metadata:(\"{}\" \"{}\")", k, v));
                        }
                        fts_parts.push(format!("({})", meta_parts.join(" AND ")));
                    }
                }
            }

            if !fts_parts.is_empty() {
                let fts_query = fts_parts.join(" AND ");
                let stmt_str = format!("
                    SELECT f.id, f.path, f.filename, f.extension, f.file_size, f.created_at, f.modified_at, f.mime_type, f.is_hidden, f.is_readonly, f.is_directory, f.tags, f.custom_metadata, f.word_count, f.reading_time, f.link_count,
                           snippet(file_search, 3, '<b>', '</b>', '...', 64) as snippet
                    FROM file_search fs
                    JOIN files f ON f.id = fs.id
                    WHERE file_search MATCH ?1
                    ORDER BY bm25(file_search)
                    LIMIT {} OFFSET {}
                ", limit, offset);

                if let Ok(mut stmt) = db_lock.conn.prepare(&stmt_str) {
                    if let Ok(mut rows) = stmt.query(rusqlite::params![fts_query]) {
                        while let Ok(Some(row)) = rows.next() {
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
                                word_count: row.get(13).unwrap_or_default(),
                                reading_time: row.get(14).unwrap_or_default(),
                                link_count: row.get(15).unwrap_or_default(),
                                snippet: row.get(16).unwrap_or(None),
                            });
                        }
                        return Ok(results);
                    }
                }
            }
        }

        let text = query.text.unwrap_or_default();
        let stmt_str = format!("
            SELECT id, path, filename, extension, file_size, created_at, modified_at, mime_type, is_hidden, is_readonly, is_directory, tags, custom_metadata, word_count, reading_time, link_count 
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
            LIMIT {} OFFSET {}
        ", limit, offset);

        let mut stmt = db_lock.conn.prepare(&stmt_str).map_err(|e| e.to_string())?;

        let q_contains = format!("%{}%", text);
        let q_exact = text.clone();
        let q_prefix = format!("{}%", text);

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
                word_count: row.get(13).unwrap_or_default(),
                reading_time: row.get(14).unwrap_or_default(),
                link_count: row.get(15).unwrap_or_default(),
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
            SELECT id, path, filename, extension, file_size, created_at, modified_at, mime_type, is_hidden, is_readonly, is_directory, tags, custom_metadata, word_count, reading_time, link_count 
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
                word_count: row.get(13).unwrap_or_default(),
                reading_time: row.get(14).unwrap_or_default(),
                link_count: row.get(15).unwrap_or_default(),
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

#[derive(serde::Serialize, serde::Deserialize)]
pub struct WorkspaceState {
    pub active_file: Option<String>,
    pub open_files_json: String,
    pub cursor_state_json: String,
    pub scroll_state_json: String,
}

#[tauri::command(rename = "vault.save_workspace_state")]
fn vault_save_workspace_state(state: tauri::State<AppState>, vault_id: String, active_file: Option<String>, open_files_json: String, cursor_state_json: String, scroll_state_json: String) -> Result<(), String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let now = Utc::now().to_rfc3339();
        let id = uuid::Uuid::new_v4().to_string(); // we could use a single row per vault_id
        db_lock.conn.execute(
            "INSERT INTO workspace_state (id, vault_id, active_file, open_files_json, cursor_state_json, scroll_state_json, updated_at) 
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(vault_id) DO UPDATE SET 
             active_file = excluded.active_file,
             open_files_json = excluded.open_files_json,
             cursor_state_json = excluded.cursor_state_json,
             scroll_state_json = excluded.scroll_state_json,
             updated_at = excluded.updated_at",
            rusqlite::params![id, vault_id, active_file, open_files_json, cursor_state_json, scroll_state_json, now],
        ).map_err(|e| e.to_string())?;
        return Ok(());
    }
    Err("Database not initialized".to_string())
}

#[tauri::command(rename = "vault.load_workspace_state")]
fn vault_load_workspace_state(state: tauri::State<AppState>, vault_id: String) -> Result<WorkspaceState, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut stmt = db_lock.conn.prepare("SELECT active_file, open_files_json, cursor_state_json, scroll_state_json FROM workspace_state WHERE vault_id = ?1").map_err(|e| e.to_string())?;
        let mut rows = stmt.query(rusqlite::params![vault_id]).map_err(|e| e.to_string())?;
        
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            return Ok(WorkspaceState {
                active_file: row.get(0).unwrap_or(None),
                open_files_json: row.get(1).unwrap_or_else(|_| "[]".to_string()),
                cursor_state_json: row.get(2).unwrap_or_else(|_| "{}".to_string()),
                scroll_state_json: row.get(3).unwrap_or_else(|_| "{}".to_string()),
            });
        }
        return Err("No workspace state found".to_string());
    }
    Err("Database not initialized".to_string())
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

#[tauri::command(rename = "vault.rebuild_search_index")]
fn vault_rebuild_search_index(
    app: AppHandle,
    state: tauri::State<AppState>,
) -> Result<(), String> {
    let db_arc = state.db.lock().unwrap().clone();
    
    if let Some(db_lock) = db_arc {
        let mut db = db_lock.lock().unwrap();
        if db.fts_enabled {
            let _ = db.conn.execute("DELETE FROM file_search", []);
        }
        let vault_path = db.vault_path.clone();
        indexer::perform_initial_index(&app, &vault_path, &mut db)
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    Err("Database not initialized".to_string())
}

#[derive(serde::Serialize)]
pub struct FileLinkInfo {
    pub path: String,
    pub filename: String,
    pub link_type: Option<String>,
    pub is_broken: bool,
}

#[derive(serde::Serialize)]
pub struct FileLinksResponse {
    pub incoming: Vec<FileLinkInfo>,
    pub outgoing: Vec<FileLinkInfo>,
}

#[tauri::command(rename = "vault.get_file_links")]
fn vault_get_file_links(state: tauri::State<AppState>, path: String) -> Result<FileLinksResponse, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut incoming = Vec::new();
        let mut outgoing = Vec::new();

        let mut stmt_in = db_lock.conn.prepare("
            SELECT fl.source_path, f.filename, fl.link_type
            FROM file_links fl
            LEFT JOIN files f ON f.path = fl.source_path
            WHERE fl.target_path = ?1
        ").unwrap();

        let mut rows = stmt_in.query(rusqlite::params![path]).unwrap();
        while let Ok(Some(row)) = rows.next() {
            incoming.push(FileLinkInfo {
                path: row.get(0).unwrap_or_default(),
                filename: row.get(1).unwrap_or_else(|_| "Unknown".to_string()),
                link_type: row.get(2).unwrap_or(None),
                is_broken: false,
            });
        }

        let mut stmt_out = db_lock.conn.prepare("
            SELECT fl.target_path, fl.target_title, f.filename, fl.link_type
            FROM file_links fl
            LEFT JOIN files f ON f.path = fl.target_path
            WHERE fl.source_path = ?1
        ").unwrap();

        let mut rows = stmt_out.query(rusqlite::params![path]).unwrap();
        while let Ok(Some(row)) = rows.next() {
            let target_path: Option<String> = row.get(0).unwrap_or(None);
            let target_title: String = row.get(1).unwrap_or_default();
            
            let is_broken = target_path.is_none();
            let path_val = target_path.unwrap_or_else(|| target_title.clone());
            
            let filename = row.get(2).unwrap_or_else(|_| target_title.clone());

            outgoing.push(FileLinkInfo {
                path: path_val,
                filename,
                link_type: row.get(3).unwrap_or(None),
                is_broken,
            });
        }

        return Ok(FileLinksResponse { incoming, outgoing });
    }
    Err("Database not initialized".to_string())
}

#[derive(serde::Serialize)]
pub struct GraphNode {
    pub id: String,
    pub title: String,
    pub tags: Option<String>,
    pub metadata: Option<String>,
}

#[derive(serde::Serialize)]
pub struct GraphEdge {
    pub source: String,
    pub target: String,
    pub link_type: Option<String>,
}

#[derive(serde::Serialize)]
pub struct GraphDataResponse {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

#[tauri::command(rename = "vault.get_graph_data")]
fn vault_get_graph_data(state: tauri::State<AppState>) -> Result<GraphDataResponse, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut nodes = Vec::new();
        let mut edges = Vec::new();

        let mut stmt_nodes = db_lock.conn.prepare("SELECT path, filename, tags, custom_metadata FROM files WHERE extension = 'md' OR extension = 'txt'").unwrap();
        let mut rows = stmt_nodes.query([]).unwrap();
        while let Ok(Some(row)) = rows.next() {
            nodes.push(GraphNode {
                id: row.get(0).unwrap_or_default(),
                title: row.get(1).unwrap_or_default(),
                tags: row.get(2).unwrap_or(None),
                metadata: row.get(3).unwrap_or(None),
            });
        }

        let mut stmt_edges = db_lock.conn.prepare("SELECT source_path, target_path, link_type FROM file_links WHERE target_path IS NOT NULL").unwrap();
        let mut rows = stmt_edges.query([]).unwrap();
        while let Ok(Some(row)) = rows.next() {
            edges.push(GraphEdge {
                source: row.get(0).unwrap_or_default(),
                target: row.get(1).unwrap_or_default(),
                link_type: row.get(2).unwrap_or(None),
            });
        }

        return Ok(GraphDataResponse { nodes, edges });
    }
    Err("Database not initialized".to_string())
}


#[derive(serde::Serialize)]
pub struct AutocompleteResult {
    pub path: String,
    pub filename: String,
}

#[tauri::command(rename = "vault.autocomplete_links")]
fn vault_autocomplete_links(state: tauri::State<AppState>, query: String) -> Result<Vec<AutocompleteResult>, String> {
    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let db_lock = db.lock().unwrap();
        let mut results = Vec::new();
        
        let q_contains = format!("%{}%", query);
        let q_exact = query.clone();
        let q_prefix = format!("{}%", query);
        
        let mut stmt = db_lock.conn.prepare("
            SELECT path, filename FROM files 
            WHERE extension = 'md' AND (filename LIKE ?1 OR path LIKE ?1)
            ORDER BY 
                CASE 
                    WHEN filename = ?2 THEN 1
                    WHEN filename LIKE ?3 THEN 2
                    WHEN filename LIKE ?1 THEN 3
                    ELSE 4
                END,
                filename ASC
            LIMIT 100
        ").map_err(|e| e.to_string())?;

        let mut rows = stmt.query(rusqlite::params![q_contains, q_exact, q_prefix]).unwrap();
        while let Ok(Some(row)) = rows.next() {
            results.push(AutocompleteResult {
                path: row.get(0).unwrap_or_default(),
                filename: row.get(1).unwrap_or_default(),
            });
        }
        return Ok(results);
    }
    Err("Database not initialized".to_string())
}

#[derive(serde::Serialize)]
pub struct PreviewResult {
    pub metadata: FileMetadata,
    pub snippet: Option<String>,
}

#[tauri::command(rename = "vault.get_preview")]
fn vault_get_preview(state: tauri::State<AppState>, path: String) -> Result<PreviewResult, String> {
    let meta = vault_get_metadata(state.clone(), path.clone())?;
    
    let full_path = resolve_path(&state, &path)?;
    let mut file = std::fs::File::open(&full_path).map_err(|e| e.to_string())?;
    use std::io::Read;
    let mut buffer = [0; 500];
    let mut snippet = None;
    if let Ok(n) = file.read(&mut buffer) {
        if n > 0 {
            snippet = Some(String::from_utf8_lossy(&buffer[..n]).to_string());
        }
    }
    
    Ok(PreviewResult {
        metadata: meta,
        snippet,
    })
}

#[tauri::command(rename = "vault.get_headings")]
fn vault_get_headings(state: tauri::State<AppState>, path: String) -> Result<Vec<String>, String> {
    let full_path = resolve_path(&state, &path)?;
    let file_content = std::fs::read_to_string(&full_path).map_err(|e| e.to_string())?;
    
    let mut headings = Vec::new();
    for line in file_content.lines() {
        if line.starts_with("# ") { headings.push(line[2..].trim().to_string()); }
        else if line.starts_with("## ") { headings.push(line[3..].trim().to_string()); }
        else if line.starts_with("### ") { headings.push(line[4..].trim().to_string()); }
        else if line.starts_with("#### ") { headings.push(line[5..].trim().to_string()); }
        else if line.starts_with("##### ") { headings.push(line[6..].trim().to_string()); }
        else if line.starts_with("###### ") { headings.push(line[7..].trim().to_string()); }
    }
    Ok(headings)
}

#[tauri::command(rename = "vault.create_file_from_link")]
fn vault_create_file_from_link(state: tauri::State<AppState>, name: String, parent_path: String) -> Result<FileMetadata, String> {
    let mut actual_parent = parent_path;
    if actual_parent.ends_with(".md") {
        if let Some(pos) = actual_parent.rfind('/') {
            actual_parent = actual_parent[..pos].to_string();
        } else if let Some(pos) = actual_parent.rfind(r"\") {
            actual_parent = actual_parent[..pos].to_string();
        } else {
            actual_parent = "".to_string();
        }
    }
    let new_path = if actual_parent.is_empty() {
        format!("{}.md", name)
    } else {
        format!("{}/{}.md", actual_parent, name)
    };
    
    vault_create_file(state.clone(), new_path.clone())?;
    
    Ok(FileMetadata {
        id: "".to_string(),
        path: new_path.clone(),
        filename: name,
        extension: Some("md".to_string()),
        file_size: 0,
        created_at: None,
        modified_at: None,
        mime_type: None,
        is_hidden: false,
        is_readonly: false,
        is_directory: false,
        tags: None,
        custom_metadata: None,
        word_count: Some(0),
        reading_time: Some(0),
        link_count: Some(0),
        snippet: None,
    })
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
                plugin::plugin_list,
                plugin::plugin_get_enabled,
                plugin::plugin_enable,
                plugin::plugin_disable,
                plugin::plugin_read_manifest,
                plugin::plugin_read_entry,
                plugin::plugin_read_storage,
                plugin::plugin_write_storage,
                plugin::plugin_remove,
                plugin::plugin_install_raw,
                plugin::plugin_install_from_folder,
                plugin::plugin_install_from_zip,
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
            vault_rebuild_search_index,
            app_update_config,
            vault_rename_recent,
            vault_remove_recent,
            vault_update_file_tags,
            vault_update_file_metadata,
            vault_get_file_links,
            vault_get_graph_data,
            vault_autocomplete_links,
            vault_get_preview,
            vault_get_headings,
            vault_create_file_from_link,
            vault_save_workspace_state,
            vault_load_workspace_state,
            vault_duplicate_note,
            file_stream::file_read_chunk,
            file_stream::file_get_size,
            embedding_storage::embedding_store,
            embedding_storage::embedding_get,
            embedding_storage::embedding_get_by_document,
            embedding_storage::embedding_delete,
            embedding_storage::embedding_delete_by_document
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
