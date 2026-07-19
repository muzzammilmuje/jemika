import re

with open('src-tauri/src/lib.rs', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Add regex to the top if not there
if 'use regex::Regex;' not in content:
    content = content.replace('use std::sync::{Arc, Mutex};', 'use std::sync::{Arc, Mutex};\nuse regex::Regex;')

# 2. Replace vault_rename_path
rename_pattern = re.compile(r'#\[tauri::command\(rename = "vault\.rename_path"\)\].*?Ok\(\(\)\)\n\}', re.DOTALL)

new_rename = '''#[derive(serde::Serialize, Clone)]
struct RenameProgress {
    total: usize,
    current: usize,
    file: String,
}

#[tauri::command(rename = "vault.rename_path")]
fn vault_rename_path(app: tauri::AppHandle, state: tauri::State<AppState>, old_path: String, new_path: String) -> Result<(), String> {
    let old_full = resolve_path(&state, &old_path)?;
    let new_full = resolve_path(&state, &new_path)?;
    if new_full.exists() {
        return Err("Target path already exists".to_string());
    }

    let db_arc = state.db.lock().unwrap().clone();
    if let Some(db) = db_arc {
        let app_handle = app.clone();
        
        tauri::async_runtime::spawn(async move {
            let mut db_lock = db.lock().unwrap();
            let vault_root = db_lock.vault_path.clone();
            
            let old_no_ext = std::path::Path::new(&old_path).file_stem().unwrap_or_default().to_string_lossy().to_string();
            let new_no_ext = std::path::Path::new(&new_path).file_stem().unwrap_or_default().to_string_lossy().to_string();

            let tx = match db_lock.conn.transaction() {
                Ok(t) => t,
                Err(e) => {
                    let _ = app_handle.emit("rename-failed", e.to_string());
                    return;
                }
            };

            let mut linking_files = Vec::new();
            {
                if let Ok(mut stmt_links) = tx.prepare("SELECT source_path FROM file_links WHERE target_path = ?1 OR target_title = ?2") {
                    if let Ok(mut rows) = stmt_links.query(rusqlite::params![old_path, old_no_ext]) {
                        while let Ok(Some(row)) = rows.next() {
                            let source: String = row.get(0).unwrap();
                            linking_files.push(source);
                        }
                    }
                }
            }
            linking_files.sort();
            linking_files.dedup();

            // Prepare rollback cache
            let mut original_contents = std::collections::HashMap::new();
            let mut success = true;

            // Rename the actual file first
            if let Err(e) = std::fs::rename(&old_full, &new_full) {
                let _ = app_handle.emit("rename-failed", format!("Failed to rename file: {}", e));
                return;
            }

            // A robust regex to match [[old_name]], [[old_name|alias]], [[old_name#heading]], etc.
            let re_pattern = format!(r"(!?)\[\[{}(?P<rest>(?:#[^\]\|]+)?(?:\^[^\]\|]+)?(?:\|[^\]]+)?)\]\]", regex::escape(&old_no_ext));
            let link_re = Regex::new(&re_pattern).unwrap();
            
            let total = linking_files.len();
            for (i, source) in linking_files.iter().enumerate() {
                let full_source = vault_root.join(source);
                if let Ok(content) = std::fs::read_to_string(&full_source) {
                    original_contents.insert(source.clone(), content.clone());
                    
                    let new_content = link_re.replace_all(&content, |caps: &regex::Captures| {
                        let is_embed = &caps[1];
                        let rest = caps.name("rest").map_or("", |m| m.as_str());
                        format!("{}[[{}{}]]", is_embed, new_no_ext, rest)
                    }).to_string();
                    
                    if new_content != content {
                        if let Err(_) = std::fs::write(&full_source, new_content) {
                            success = false;
                            break;
                        }
                    }
                }
                let _ = app_handle.emit("rename-progress", RenameProgress { total, current: i + 1, file: source.clone() });
            }

            if success {
                if let Err(_) = tx.commit() {
                    success = false;
                }
            }

            if !success {
                // Rollback
                let _ = std::fs::rename(&new_full, &old_full); // Try to revert file name
                for (source, old_content) in original_contents {
                    let full_source = vault_root.join(&source);
                    let _ = std::fs::write(&full_source, old_content);
                }
                let _ = app_handle.emit("rename-failed", "Rename failed during content replacement. Changes rolled back.".to_string());
            } else {
                let _ = app_handle.emit("rename-completed", ());
            }
        });
        Ok(())
    } else {
        Err("Database not initialized".to_string())
    }
}
'''

content = rename_pattern.sub(new_rename, content)

# 3. Add new commands before run()
new_commands = '''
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
        
        // Return duplicates disambiguated by path, but prefer filename matches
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
    let content = std::fs::read_to_string(&full_path).map_err(|e| e.to_string())?;
    
    let mut headings = Vec::new();
    for line in content.lines() {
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
        } else if let Some(pos) = actual_parent.rfind(r"\\") {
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
    
    // Fallback minimal metadata, as the watcher will index it fully in <50ms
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

'''

content = content.replace('#[cfg_attr(mobile, tauri::mobile_entry_point)]', new_commands + '#[cfg_attr(mobile, tauri::mobile_entry_point)]')

# 4. Add handlers to run()
run_pattern = re.compile(r'invoke_handler\(tauri::generate_handler\!\[(.*?)\]\)', re.DOTALL)
def add_handlers(m):
    handlers = m.group(1).strip()
    return 'invoke_handler(tauri::generate_handler![' + handlers + ',\n            vault_autocomplete_links,\n            vault_get_preview,\n            vault_get_headings,\n            vault_create_file_from_link\n        ])'

content = run_pattern.sub(add_handlers, content)

with open('src-tauri/src/lib.rs', 'w', encoding='utf-8') as f:
    f.write(content)

