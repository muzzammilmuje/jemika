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
            file_size, created_at, modified_at, mime_type, is_hidden, is_readonly,
            word_count, reading_time, link_count
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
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
            is_readonly = excluded.is_readonly,
            word_count = excluded.word_count,
            reading_time = excluded.reading_time,
            link_count = excluded.link_count",
    )?;

    // We will initialize regexes outside the loop for performance
    // Use strict regex to avoid conflicts with markdown syntax or false invalid brackets
    let wiki_regex = regex::Regex::new(r"\[\[([^\[\]]+)\]\]").unwrap();
    let md_regex = regex::Regex::new(r"\[([^\[\]]+)\]\((.*?)\)").unwrap();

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

        let mut word_count = 0;
        let mut reading_time = 0;
        let mut link_count = 0;
        let mut extracted_links = Vec::new();

        let content = if extension.as_deref() == Some("md") || extension.as_deref() == Some("txt") {
            let text = fs::read_to_string(path).unwrap_or_default();
            if extension.as_deref() == Some("md") {
                word_count = text.split_whitespace().count() as i32;
                reading_time = (word_count as f32 / 200.0).ceil() as i32;
                
                for cap in wiki_regex.captures_iter(&text) {
                    if let Some(m) = cap.get(1) {
                        let link = m.as_str().to_string();
                        let normalized_link = if link.ends_with(".md") { link } else { format!("{}.md", link) };
                        extracted_links.push((normalized_link, "wiki".to_string()));
                    }
                }
                for cap in md_regex.captures_iter(&text) {
                    if let Some(m) = cap.get(1) {
                        let link = m.as_str().to_string();
                        // Ignore external HTTP links for vault relationships
                        if !link.starts_with("http") && !link.starts_with("https") {
                            extracted_links.push((link, "markdown".to_string()));
                        }
                    }
                }
                
                // Deduplicate links
                extracted_links.sort();
                extracted_links.dedup();
                link_count = extracted_links.len() as i32;
            }
            text
        } else {
            String::new()
        };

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
            is_readonly,
            word_count,
            reading_time,
            link_count
        ])?;

        // Process extracted links
        if !extracted_links.is_empty() || extension.as_deref() == Some("md") {
            let mut stmt_del_links = tx.prepare_cached("DELETE FROM file_links WHERE source_path = ?1")?;
            stmt_del_links.execute(params![relative_path])?;
            
            let mut stmt_ins_link = tx.prepare_cached(
                "INSERT INTO file_links (source_path, target_path, link_type, created_at, updated_at) 
                 VALUES (?1, ?2, ?3, strftime('%s','now'), strftime('%s','now'))"
            )?;
            for (target, link_type) in extracted_links {
                let _ = stmt_ins_link.execute(params![relative_path, target, link_type]);
            }
        }

        if db.fts_enabled {
            // Get the actual assigned ID and existing tags/metadata for the file
            let mut stmt_get = tx.prepare_cached("SELECT id, tags, custom_metadata FROM files WHERE path = ?1")?;
            let (actual_id, existing_tags, existing_metadata): (String, Option<String>, Option<String>) = stmt_get
                .query_row(params![relative_path], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
                .unwrap_or((id, None, None));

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
