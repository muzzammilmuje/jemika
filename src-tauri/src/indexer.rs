use crate::db::Database;
use walkdir::WalkDir;
use std::path::Path;
use uuid::Uuid;
use rusqlite::params;
use chrono::{DateTime, Utc};
use tauri::{AppHandle, Emitter};
use serde::Serialize;

#[derive(Clone, Serialize)]
struct IndexProgressPayload {
    count: usize,
}

pub fn perform_initial_index(app: &AppHandle, vault_path: &Path, db: &mut Database) -> rusqlite::Result<()> {
    let tx = db.conn.transaction()?;

    let mut stmt = tx.prepare(
        "INSERT INTO files (id, path, filename, extension, last_modified, is_directory)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(path) DO UPDATE SET 
            filename = excluded.filename,
            extension = excluded.extension,
            last_modified = excluded.last_modified,
            is_directory = excluded.is_directory",
    )?;

    let mut count = 0;
    for entry in WalkDir::new(vault_path).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();
        
        // Skip .mujeos and .git folders
        if path.components().any(|c| c.as_os_str() == ".mujeos" || c.as_os_str() == ".git") {
            continue;
        }

        let is_dir = entry.file_type().is_dir();
        
        let relative_path = match path.strip_prefix(vault_path) {
            Ok(p) => p.to_string_lossy().to_string(),
            Err(_) => continue,
        };

        if relative_path.is_empty() {
            continue; // Skip the root vault directory itself
        }

        let filename = path.file_name().unwrap_or_default().to_string_lossy().to_string();
        let extension = path.extension().map(|e| e.to_string_lossy().to_string());
        
        let metadata = entry.metadata().ok();
        let last_modified: Option<String> = metadata.and_then(|m| {
            m.modified().ok().map(|time| {
                let datetime: DateTime<Utc> = time.into();
                datetime.to_rfc3339()
            })
        });

        let id = Uuid::new_v4().to_string();

        stmt.execute(params![
            id,
            relative_path,
            filename,
            extension,
            last_modified,
            is_dir
        ])?;
        
        count += 1;
        if count % 100 == 0 {
            let _ = app.emit("vault:index-progress", IndexProgressPayload { count });
        }
    }
    
    let _ = app.emit("vault:index-progress", IndexProgressPayload { count });
    
    drop(stmt);
    tx.commit()?;

    Ok(())
}
