use crate::db::Database;
use crate::parser::wikilink::{parse_links, ParsedLink};
use crate::resolver::link_resolver::resolve_link;
use chrono::{DateTime, Utc};
use mime_guess::from_path;
use rusqlite::params;
use serde::Serialize;
use std::fs;
use std::path::Path;
use tauri::{AppHandle, Emitter};
use uuid::Uuid;
use walkdir::WalkDir;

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

pub fn parse_frontmatter(content: &str) -> (String, Option<String>, Option<String>) {
    if !content.starts_with("---\n") && !content.starts_with("---\r\n") {
        return (content.to_string(), None, None);
    }

    let nl_len = if content.starts_with("---\r\n") { 5 } else { 4 };
    let rest = &content[nl_len..];

    let (frontmatter, body) = if let Some(idx) = rest.find("\n---") {
        let fm = &rest[..idx];
        let body_start = idx + 4;
        let mut b = if body_start < rest.len() {
            &rest[body_start..]
        } else {
            ""
        };
        if b.starts_with('\r') { b = &b[1..]; }
        if b.starts_with('\n') { b = &b[1..]; }
        (fm, b.to_string())
    } else {
        return (content.to_string(), None, None);
    };

    let parsed: Result<serde_yaml::Value, _> = serde_yaml::from_str(frontmatter);
    match parsed {
        Ok(serde_yaml::Value::Mapping(mut map)) => {
            let tags_key = serde_yaml::Value::String("tags".to_string());
            let tags_json = if let Some(tags_val) = map.remove(&tags_key) {
                match tags_val {
                    serde_yaml::Value::Sequence(seq) => {
                        let tags: Vec<String> = seq.into_iter().filter_map(|v| v.as_str().map(String::from)).collect();
                        serde_json::to_string(&tags).ok()
                    }
                    serde_yaml::Value::String(s) => {
                        let tags: Vec<String> = s.split(',').map(|t| t.trim().to_string()).filter(|t| !t.is_empty()).collect();
                        serde_json::to_string(&tags).ok()
                    }
                    _ => None,
                }
            } else {
                None
            };

            let metadata_json = if !map.is_empty() {
                let mut json_map = serde_json::Map::new();
                for (k, v) in map {
                    if let Some(k_str) = k.as_str() {
                        if let Ok(json_v) = serde_json::to_value(v) {
                            json_map.insert(k_str.to_string(), json_v);
                        }
                    }
                }
                serde_json::to_string(&json_map).ok()
            } else {
                None
            };

            (body, tags_json, metadata_json)
        }
        _ => (content.to_string(), None, None),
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
    // Pass 1: Insert files
    let tx = db.conn.transaction()?;

    let mut stmt = tx.prepare(
        "INSERT INTO files (
            id, path, filename, extension, last_modified, is_directory,
            file_size, created_at, modified_at, mime_type, is_hidden, is_readonly,
            word_count, reading_time, link_count, tags, custom_metadata
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)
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
            link_count = excluded.link_count,
            tags = COALESCE(excluded.tags, files.tags),
            custom_metadata = COALESCE(excluded.custom_metadata, files.custom_metadata)",
    )?;

    let mut count = 0;
    let mut markdown_files = Vec::new();

    for entry in WalkDir::new(vault_path).into_iter().filter_map(|e| e.ok()) {
        let path = entry.path();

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
            continue;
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

        let modified_at = last_modified.clone();

        let id = Uuid::new_v4().to_string();

        let mut word_count = 0;
        let mut reading_time = 0;
        let link_count = 0;

        let mut fm_tags = None;
        let mut fm_meta = None;

        let content = if extension.as_deref() == Some("md") || extension.as_deref() == Some("txt") {
            let text = fs::read_to_string(path).unwrap_or_default();
            if extension.as_deref() == Some("md") {
                let (body, t, m) = parse_frontmatter(&text);
                fm_tags = t;
                fm_meta = m;

                word_count = body.split_whitespace().count() as i32;
                reading_time = (word_count as f32 / 200.0).ceil() as i32;
                
                markdown_files.push((relative_path.clone(), body.clone()));
                body
            } else {
                text
            }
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
            link_count,
            fm_tags,
            fm_meta
        ])?;

        if db.fts_enabled {
            let mut stmt_get = tx.prepare_cached("SELECT id, tags, custom_metadata FROM files WHERE path = ?1")?;
            let (actual_id, existing_tags, existing_metadata): (String, Option<String>, Option<String>) = stmt_get
                .query_row(params![relative_path], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
                .unwrap_or((id, None, None));

            let mut stmt_del_fts = tx.prepare_cached("DELETE FROM file_search WHERE path = ?1")?;
            stmt_del_fts.execute(params![relative_path])?;

            let final_tags = existing_tags.or(fm_tags);
            let final_metadata = existing_metadata.or(fm_meta);
            let serialized_metadata = final_metadata.as_deref().map(serialize_metadata).unwrap_or_default();

            let mut stmt_fts = tx.prepare_cached(
                "INSERT INTO file_search (id, path, filename, content, tags, custom_metadata)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
            )?;
            stmt_fts.execute(params![
                actual_id,
                relative_path,
                filename,
                content,
                final_tags.unwrap_or_default(),
                serialized_metadata
            ])?;
        }

        count += 1;
        if count % 100 == 0 {
            let _ = app.emit("vault:index-progress", IndexProgressPayload { count });
        }
    }

    drop(stmt);
    tx.commit()?;

    // Pass 2: Index links
    let tx2 = db.conn.transaction()?;
    for (source_path, content) in markdown_files {
        index_file_links_tx(&tx2, &source_path, &content)?;
    }
    tx2.commit()?;

    let _ = app.emit("vault:index-progress", IndexProgressPayload { count });

    Ok(())
}

pub fn index_single_file_tx(
    tx: &rusqlite::Transaction,
    vault_path: &Path,
    relative_path: &str,
    fts_enabled: bool,
) -> rusqlite::Result<()> {
    let full_path = vault_path.join(relative_path);
    if !full_path.exists() {
        return Ok(());
    }

    let is_dir = full_path.is_dir();
    let filename = full_path.file_name().unwrap_or_default().to_string_lossy().to_string();
    let extension = full_path.extension().map(|e| e.to_string_lossy().to_string());
    let metadata = full_path.metadata().ok();

    let file_size = metadata.as_ref().map(|m| m.len() as i64).unwrap_or(0);
    let is_readonly = metadata.as_ref().map(|m| m.permissions().readonly()).unwrap_or(false);
    let is_hidden = filename.starts_with('.');
    let mime_type = if is_dir {
        "inode/directory".to_string()
    } else {
        from_path(&full_path).first_or_octet_stream().to_string()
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

    let mut word_count = 0;
    let mut reading_time = 0;
    let mut fm_tags = None;
    let mut fm_meta = None;

    let content = if !is_dir && (extension.as_deref() == Some("md") || extension.as_deref() == Some("txt")) {
        let text = fs::read_to_string(&full_path).unwrap_or_default();
        if extension.as_deref() == Some("md") {
            let (body, t, m) = parse_frontmatter(&text);
            fm_tags = t;
            fm_meta = m;
            word_count = body.split_whitespace().count() as i32;
            reading_time = (word_count as f32 / 200.0).ceil() as i32;
            body
        } else {
            text
        }
    } else {
        String::new()
    };

    let mut stmt = tx.prepare_cached(
        "INSERT INTO files (
            id, path, filename, extension, last_modified, is_directory,
            file_size, created_at, modified_at, mime_type, is_hidden, is_readonly,
            word_count, reading_time, link_count, tags, custom_metadata
         )
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 0, ?15, ?16)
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
            tags = COALESCE(excluded.tags, files.tags),
            custom_metadata = COALESCE(excluded.custom_metadata, files.custom_metadata)"
    )?;

    let id = Uuid::new_v4().to_string();
    stmt.execute(params![
        id, relative_path, filename, extension, last_modified, is_dir,
        file_size, created_at, last_modified, mime_type, is_hidden, is_readonly,
        word_count, reading_time, fm_tags, fm_meta
    ])?;

    if fts_enabled {
        let mut stmt_get = tx.prepare_cached("SELECT id, tags, custom_metadata FROM files WHERE path = ?1")?;
        let (actual_id, existing_tags, existing_metadata): (String, Option<String>, Option<String>) = stmt_get
            .query_row(params![relative_path], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .unwrap_or((id, None, None));

        let mut stmt_del_fts = tx.prepare_cached("DELETE FROM file_search WHERE path = ?1")?;
        stmt_del_fts.execute(params![relative_path])?;

        let final_tags = existing_tags.or(fm_tags);
        let final_metadata = existing_metadata.or(fm_meta);
        let serialized_metadata = final_metadata.as_deref().map(serialize_metadata).unwrap_or_default();

        let mut stmt_fts = tx.prepare_cached(
            "INSERT INTO file_search (id, path, filename, content, tags, custom_metadata)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
        )?;
        stmt_fts.execute(params![
            actual_id, relative_path, filename, content.clone(),
            final_tags.unwrap_or_default(), serialized_metadata
        ])?;
    }

    if !is_dir && extension.as_deref() == Some("md") {
        index_file_links_tx(tx, relative_path, &content)?;
    }

    Ok(())
}

pub fn index_file_links(db: &mut Database, source_path: &str, content: &str) -> rusqlite::Result<()> {
    let tx = db.conn.transaction()?;
    index_file_links_tx(&tx, source_path, content)?;
    tx.commit()?;
    Ok(())
}

fn index_file_links_tx(tx: &rusqlite::Transaction, source_path: &str, content: &str) -> rusqlite::Result<()> {
    tx.execute("DELETE FROM file_links WHERE source_path = ?1", params![source_path])?;

    let parsed_links = parse_links(content);
    let mut link_count = 0;

    let mut stmt_ins = tx.prepare_cached(
        "INSERT OR IGNORE INTO file_links (source_path, raw_target, target_title, target_path, alias, link_type, created_at, updated_at) 
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, strftime('%s','now'), strftime('%s','now'))"
    )?;

    for parsed in parsed_links {
        let resolved = resolve_link(tx, source_path, parsed.clone());
        let _ = stmt_ins.execute(params![
            source_path,
            parsed.raw_target,
            parsed.target_title,
            resolved.resolved_path,
            parsed.alias,
            parsed.link_type.to_string()
        ]);
        link_count += 1;
    }
    
    tx.execute("UPDATE files SET link_count = ?1 WHERE path = ?2", params![link_count, source_path])?;

    Ok(())
}

pub fn resolve_broken_links_pointing_to(db: &mut Database, target_path: &str) -> rusqlite::Result<()> {
    let tx = db.conn.transaction()?;
    let target_title = Path::new(target_path).file_stem().unwrap_or_default().to_string_lossy().to_string();

    let mut to_update = Vec::new();
    {
        let mut stmt = tx.prepare("SELECT id, source_path, raw_target, target_title, alias, link_type FROM file_links WHERE target_path IS NULL AND target_title = ?1")?;
        let mut rows = stmt.query(params![target_title])?;
        
        while let Ok(Some(row)) = rows.next() {
            let id: i32 = row.get(0)?;
            let source_path: String = row.get(1)?;
            let parsed = ParsedLink {
                raw_target: row.get(2)?,
                target_title: row.get(3)?,
                alias: row.get(4)?,
                link_type: match row.get::<_, String>(5)?.as_str() {
                    "Embed" => crate::parser::wikilink::LinkType::Embed,
                    "Markdown" => crate::parser::wikilink::LinkType::Markdown,
                    _ => crate::parser::wikilink::LinkType::Wiki,
                },
            };
            to_update.push((id, source_path, parsed));
        }
    }

    let mut stmt_upd = tx.prepare("UPDATE file_links SET target_path = ?1, updated_at = strftime('%s','now') WHERE id = ?2")?;
    for (id, source_path, parsed) in to_update {
        let resolved = resolve_link(&tx, &source_path, parsed);
        if let Some(path) = resolved.resolved_path {
            stmt_upd.execute(params![path, id])?;
        }
    }
    drop(stmt_upd);
    
    tx.commit()?;
    Ok(())
}

pub fn handle_file_deletion(db: &mut Database, deleted_path: &str) -> rusqlite::Result<()> {
    let tx = db.conn.transaction()?;
    tx.execute("DELETE FROM file_links WHERE source_path = ?1", params![deleted_path])?;
    tx.execute("UPDATE file_links SET target_path = NULL, updated_at = strftime('%s','now') WHERE target_path = ?1", params![deleted_path])?;
    tx.commit()?;
    Ok(())
}
