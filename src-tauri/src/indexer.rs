use crate::db::Database;
use chrono::{DateTime, Utc};
use mime_guess::from_path;
use rusqlite::params;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Emitter};
use uuid::Uuid;
use walkdir::WalkDir;
use std::fs;

pub fn serialize_metadata(json_str: &str) -> String {
    if json_str.is_empty() {
        return String::new();
    }
    match serde_json::from_str::<serde_json::Value>(json_str) {
        Ok(serde_json::Value::Object(map)) => {
            let mut parts = Vec::new();
            for (k, v) in map {
                if let serde_json::Value::String(s) = v {
                    parts.push(format!("{}:{}", k, s));
                } else {
                    parts.push(format!("{}:{}", k, v));
                }
            }
            parts.join(" ")
        }
        _ => json_str.to_string(), // Fallback
    }
}

#[derive(Clone, Serialize)]
struct IndexProgressPayload {
    count: usize,
}

pub fn perform_initial_index(
    app: &AppHandle,
    vault_path: &Path,
    db: &mut Database,
) -> rusqlite::Result<()> {
    let tx = db.conn.transaction()?;

    let mut stmt = tx.prepare(
        "INSERT INTO files (
            id, path, filename, extension, last_modified, is_directory,
            file_size, created_at, modified_at, mime_type, is_hidden, is_readonly
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
         ON CONFLICT(path) DO UPDATE SET 
            filename = excluded.filename,
            extension = excluded.extension,
            last_modified = excluded.last_modified,
            is_directory = excluded.is_directory,
            file_size = excluded.file_size,
            created_at = excluded.created_at,
            modified_at = excluded.modified_at,
            mime_type = excluded.mime_type,
            is_hidden = excluded.is_hidden,
            is_readonly = excluded.is_readonly",
    )?;

    let mut count = 0;
    for entry in WalkDir::new(vault_path).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();

        // Skip .mujeos and .git folders
        if path
            .components()
            .any(|c| c.as_os_str() == ".mujeos" || c.as_os_str() == ".git")
        {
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

        let filename = path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();
        let extension = path.extension().map(|e| e.to_string_lossy().to_string());

        let metadata = entry.metadata().ok();

        let file_size = metadata.as_ref().map(|m| m.len() as i64).unwrap_or(0);
        let is_readonly = metadata
            .as_ref()
            .map(|m| m.permissions().readonly())
            .unwrap_or(false);
        let is_hidden = filename.starts_with('.');

        let mime_type = if is_dir {
            "inode/directory".to_string()
        } else {
            from_path(path).first_or_octet_stream().to_string()
        };

        let last_modified: Option<String> = metadata.as_ref().and_then(|m| {
            m.modified().ok().map(|time| {
                let datetime: DateTime<Utc> = time.into();
                datetime.to_rfc3339()
            })
        });

        let created_at: Option<String> = metadata.as_ref().and_then(|m| {
            m.created().ok().map(|time| {
                let datetime: DateTime<Utc> = time.into();
                datetime.to_rfc3339()
            })
        });

        let modified_at = last_modified.clone(); // Alias

        let id = Uuid::new_v4().to_string();

        stmt.execute(params![
            id,
            relative_path,
            filename,
            extension,
            last_modified,
            is_dir,
            file_size,
            created_at,
            modified_at,
            mime_type,
            is_hidden,
            is_readonly
        ])?;

        if db.fts_enabled {
            // Get the actual assigned ID and existing tags/metadata for the file
            let mut stmt_get = tx.prepare_cached("SELECT id, tags, custom_metadata FROM files WHERE path = ?1")?;
            let (actual_id, existing_tags, existing_metadata): (String, Option<String>, Option<String>) = stmt_get
                .query_row(params![relative_path], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
                .unwrap_or((id, None, None));

            let content = if extension.as_deref() == Some("md") || extension.as_deref() == Some("txt") {
                fs::read_to_string(path).unwrap_or_default()
            } else {
                String::new()
            };

            let serialized_metadata = existing_metadata.as_deref().map(serialize_metadata).unwrap_or_default();

            // Clear old index
            let mut stmt_del_fts = tx.prepare_cached("DELETE FROM file_search WHERE path = ?1")?;
            stmt_del_fts.execute(params![relative_path])?;

            // Insert new FTS entry
            let mut stmt_fts = tx.prepare_cached(
                "INSERT INTO file_search (id, path, filename, content, tags, custom_metadata)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
            )?;
            stmt_fts.execute(params![
                actual_id,
                relative_path,
                filename,
                content,
                existing_tags.unwrap_or_default(),
                serialized_metadata
            ])?;
        }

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
