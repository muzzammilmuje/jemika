use crate::db::Database;
use chrono::{DateTime, Utc};
use crossbeam_channel::{unbounded, Receiver, Sender};
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher as NotifyWatcher};
use rusqlite::params;
use serde::Serialize;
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
        let debounce_duration = Duration::from_millis(300);

        loop {
            let first_event = match rx.recv() {
                Ok(e) => e,
                Err(_) => break, // Channel disconnected
            };

            let mut events = vec![first_event];

            while let Ok(event) = rx.recv_timeout(debounce_duration) {
                events.push(event);
            }

            let mut relevant_paths = Vec::new();
            for event in events {
                for path in event.paths {
                    if !path
                        .components()
                        .any(|c| c.as_os_str() == ".mujeos" || c.as_os_str() == ".git")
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
                            Ok(p) => p.to_string_lossy().to_string(),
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
                                relative_path,
                                filename,
                                extension,
                                last_modified,
                                is_dir
                            ]);
                            updated_count += 1;
                            modified_files.push(relative_path);
                        } else {
                            let _ = stmt_delete.execute(params![&relative_path]);
                            updated_count += 1;
                            modified_files.push(relative_path);
                        }
                    }
                }
                let _ = tx.commit();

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
            }; // <-- ADDED SEMICOLON HERE
        }
    });

    Ok(VaultWatcher { _watcher: watcher })
}
