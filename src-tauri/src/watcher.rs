use crate::db::Database;
use chrono::{DateTime, Utc};
use crossbeam_channel::{unbounded, Receiver, Sender};
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher as NotifyWatcher};
use rusqlite::params;
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

#[derive(Clone, Serialize)]
struct SyncCompletePayload {
    count: usize,
}

#[derive(Clone, Serialize)]
struct FileModifiedPayload {
    files: Vec<String>,
}

pub struct VaultWatcher {
    _watcher: RecommendedWatcher,
}

pub fn start_watcher(
    vault_path: PathBuf,
    db: Arc<Mutex<Database>>,
    app_handle: AppHandle,
) -> rusqlite::Result<VaultWatcher> {
    let (tx, rx): (Sender<Event>, Receiver<Event>) = unbounded();

    let mut watcher = RecommendedWatcher::new(
        move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                let _ = tx.send(event);
            }
        },
        Config::default(),
    )
    .expect("Failed to create watcher");

    watcher
        .watch(&vault_path, RecursiveMode::Recursive)
        .expect("Failed to watch vault path");

    let v_path = vault_path.clone();

    thread::spawn(move || {
        let debounce_duration = Duration::from_millis(250);

        while let Ok(first_event) = rx.recv() {
            let mut events = vec![first_event];

            while let Ok(event) = rx.recv_timeout(debounce_duration) {
                events.push(event);
            }

            let mut relevant_paths = Vec::new();
            for event in events {
                for path in event.paths {
                    if !path
                        .components()
                        .any(|c| c.as_os_str() == ".mujeos" || c.as_os_str() == ".git" || c.as_os_str() == ".trash")
                    {
                        relevant_paths.push(path);
                    }
                }
            }

            relevant_paths.sort();
            relevant_paths.dedup();

            if relevant_paths.is_empty() {
                continue;
            }

            let mut db_lock = db.lock().unwrap();
            let mut updated_count = 0;
            let mut modified_files = Vec::new();
            let fts_enabled = db_lock.fts_enabled;
            
            let mut to_index_links = Vec::new();
            let mut to_resolve_pointing_to = Vec::new();
            let mut to_delete_links = Vec::new();

            if let Ok(tx) = db_lock.conn.transaction() {
                {
                    let mut stmt_insert = tx.prepare(
                        "INSERT INTO files (id, path, filename, extension, last_modified, is_directory)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                         ON CONFLICT(path) DO UPDATE SET 
                            filename = excluded.filename,
                            extension = excluded.extension,
                            last_modified = excluded.last_modified,
                            is_directory = excluded.is_directory",
                    ).unwrap();

                    let mut stmt_delete = tx.prepare("DELETE FROM files WHERE path = ?1").unwrap();

                    for path in relevant_paths {
                        let relative_path = match path.strip_prefix(&v_path) {
                            Ok(p) => p.to_string_lossy().replace('\\', "/"),
                            Err(_) => continue,
                        };

                        if relative_path.is_empty() {
                            continue;
                        }

                        if path.exists() {
                            let is_dir = path.is_dir();
                            let filename = path
                                .file_name()
                                .unwrap_or_default()
                                .to_string_lossy()
                                .to_string();
                            let extension =
                                path.extension().map(|e| e.to_string_lossy().to_string());
                            let metadata = path.metadata().ok();
                            let last_modified: Option<String> = metadata.and_then(|m| {
                                m.modified().ok().map(|time| {
                                    let datetime: DateTime<Utc> = time.into();
                                    datetime.to_rfc3339()
                                })
                            });
                            let id = Uuid::new_v4().to_string();

                            let _ = stmt_insert.execute(params![
                                id,
                                &relative_path,
                                filename,
                                extension,
                                last_modified,
                                is_dir
                            ]);
                            
                            let mut content = String::new();

                            if !is_dir && (extension.as_deref() == Some("md") || extension.as_deref() == Some("txt")) {
                                let text = fs::read_to_string(&path).unwrap_or_default();
                                if extension.as_deref() == Some("md") {
                                    let (body, t, m) = crate::indexer::parse_frontmatter(&text);
                                    if t.is_some() || m.is_some() {
                                        let mut stmt_update_files = tx.prepare_cached(
                                            "UPDATE files SET tags = COALESCE(?1, tags), custom_metadata = COALESCE(?2, custom_metadata) WHERE path = ?3"
                                        ).unwrap();
                                        let _ = stmt_update_files.execute(params![t, m, &relative_path]);
                                    }
                                    content = body;
                                } else {
                                    content = text;
                                }
                            }
                            
                            if fts_enabled {
                                let mut stmt_get = tx.prepare_cached("SELECT id, tags, custom_metadata FROM files WHERE path = ?1").unwrap();
                                let (actual_id, existing_tags, existing_metadata): (String, Option<String>, Option<String>) = stmt_get
                                    .query_row(params![&relative_path], |row| Ok((row.get(0).unwrap_or_default(), row.get(1).unwrap_or_default(), row.get(2).unwrap_or_default())))
                                    .unwrap_or((id, None, None));

                                let serialized_metadata = existing_metadata.as_deref().map(crate::indexer::serialize_metadata).unwrap_or_default();

                                let mut stmt_del_fts = tx.prepare_cached("DELETE FROM file_search WHERE path = ?1").unwrap();
                                let _ = stmt_del_fts.execute(params![&relative_path]);

                                let mut stmt_fts = tx.prepare_cached(
                                    "INSERT INTO file_search (id, path, filename, content, tags, custom_metadata)
                                     VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
                                ).unwrap();
                                let _ = stmt_fts.execute(params![
                                    actual_id,
                                    &relative_path,
                                    filename,
                                    content.clone(),
                                    existing_tags.unwrap_or_default(),
                                    serialized_metadata
                                ]);
                            }

                            updated_count += 1;
                            modified_files.push(relative_path.clone());
                            
                            if !is_dir && extension.as_deref() == Some("md") {
                                to_index_links.push((relative_path.clone(), content));
                                to_resolve_pointing_to.push(relative_path);
                            }
                        } else {
                            let _ = stmt_delete.execute(params![&relative_path]);
                            
                            if fts_enabled {
                                let mut stmt_del_fts = tx.prepare_cached("DELETE FROM file_search WHERE path = ?1").unwrap();
                                let _ = stmt_del_fts.execute(params![&relative_path]);
                            }

                            updated_count += 1;
                            modified_files.push(relative_path.clone());
                            to_delete_links.push(relative_path);
                        }
                    }
                }
                let _ = tx.commit();
            };
            
            for (path, content) in to_index_links {
                let _ = crate::indexer::index_file_links(&mut db_lock, &path, &content);
            }
            for path in to_resolve_pointing_to {
                let _ = crate::indexer::resolve_broken_links_pointing_to(&mut db_lock, &path);
            }
            for path in to_delete_links {
                let _ = crate::indexer::handle_file_deletion(&mut db_lock, &path);
            }

            if updated_count > 0 {
                let _ = app_handle.emit(
                    "vault:sync-complete",
                    SyncCompletePayload {
                        count: updated_count,
                    },
                );
                let _ = app_handle.emit(
                    "vault:file-modified",
                    FileModifiedPayload {
                        files: modified_files,
                    },
                );
            }
        }
    });

    Ok(VaultWatcher { _watcher: watcher })
}
