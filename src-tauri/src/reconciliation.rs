use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FileFingerprint {
    pub path: String,
    pub size: u64,
    pub modified_time: u64,
}

pub fn get_saved_fingerprints(vault_path: &Path) -> Result<Vec<FileFingerprint>, String> {
    let fp_path = vault_path.join(".zeevault").join("fingerprints.json");
    if !fp_path.exists() {
        return Ok(Vec::new());
    }
    let data = match fs::read_to_string(&fp_path) {
        Ok(d) => d,
        Err(_) => return Ok(Vec::new()),
    };
    
    match serde_json::from_str(&data) {
        Ok(fps) => Ok(fps),
        Err(e) => {
            eprintln!("Warning: fingerprints.json is corrupted: {}. Recovering as empty.", e);
            let _ = fs::remove_file(&fp_path);
            Ok(Vec::new())
        }
    }
}

pub fn save_fingerprints(vault_path: &Path, fingerprints: Vec<FileFingerprint>) -> Result<(), String> {
    let fp_path = vault_path.join(".zeevault").join("fingerprints.json");
    let zee_dir = vault_path.join(".zeevault");
    if !zee_dir.exists() {
        fs::create_dir_all(&zee_dir).map_err(|e| e.to_string())?;
    }
    let data = serde_json::to_string_pretty(&fingerprints).map_err(|e| e.to_string())?;
    fs::write(fp_path, data).map_err(|e| e.to_string())
}

pub fn get_current_fingerprints(vault_path: &Path) -> Result<Vec<FileFingerprint>, String> {
    let mut fingerprints = Vec::new();
    if !vault_path.exists() {
        return Ok(fingerprints);
    }
    scan_dir(vault_path, vault_path, &mut fingerprints)?;
    Ok(fingerprints)
}

fn scan_dir(root: &Path, current: &Path, fingerprints: &mut Vec<FileFingerprint>) -> Result<(), String> {
    let entries = fs::read_dir(current).map_err(|e| e.to_string())?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            let file_name = path.file_name().unwrap_or_default().to_string_lossy();
            if file_name == ".zeevault" || file_name == ".trash" || file_name == ".git" || file_name == ".mujeos" {
                continue;
            }
            scan_dir(root, &path, fingerprints)?;
        } else {
            if let Ok(metadata) = entry.metadata() {
                let rel_path = path.strip_prefix(root).unwrap_or(&path).to_string_lossy().replace("\\", "/");
                let size = metadata.len();
                let modified_time = metadata.modified()
                    .unwrap_or(SystemTime::UNIX_EPOCH)
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs();
                fingerprints.push(FileFingerprint {
                    path: rel_path.to_string(),
                    size,
                    modified_time,
                });
            }
        }
    }
    Ok(())
}

pub fn reconcile_vault(db_conn: &mut rusqlite::Connection, vault_path: &Path) -> Result<(Vec<String>, Vec<String>, Vec<String>), String> {
    let saved = get_saved_fingerprints(vault_path)?;
    let current = get_current_fingerprints(vault_path)?;

    let mut added = Vec::new();
    let mut deleted = Vec::new();
    let mut modified = Vec::new();

    for curr in &current {
        if let Some(s) = saved.iter().find(|x| x.path == curr.path) {
            if s.size != curr.size || s.modified_time != curr.modified_time {
                modified.push(curr.path.clone());
            }
        } else {
            added.push(curr.path.clone());
        }
    }

    for s in &saved {
        if !current.iter().any(|x| x.path == s.path) {
            deleted.push(s.path.clone());
        }
    }

    // Process deletions in DB
    if !deleted.is_empty() {
        let tx = db_conn.transaction().map_err(|e| e.to_string())?;
        for d in &deleted {
            let _ = tx.execute("DELETE FROM files WHERE path = ?1", rusqlite::params![d]);
            let _ = tx.execute("DELETE FROM file_search WHERE path = ?1", rusqlite::params![d]);
            let _ = tx.execute("DELETE FROM file_links WHERE source_path = ?1", rusqlite::params![d]);
            let _ = tx.execute("UPDATE file_links SET target_path = NULL WHERE target_path = ?1", rusqlite::params![d]);
        }
        tx.commit().map_err(|e| e.to_string())?;
    }

    // Process additions and modifications in DB
    if !added.is_empty() || !modified.is_empty() {
        let tx = db_conn.transaction().map_err(|e| e.to_string())?;
        // Check if FTS is enabled
        let fts_enabled = tx.query_row("SELECT name FROM sqlite_master WHERE type='table' AND name='file_search'", [], |_| Ok(true)).unwrap_or(false);
        
        for a in &added {
            let _ = crate::indexer::index_single_file_tx(&tx, vault_path, a, fts_enabled);
        }
        for m in &modified {
            let _ = crate::indexer::index_single_file_tx(&tx, vault_path, m, fts_enabled);
        }
        tx.commit().map_err(|e| e.to_string())?;
    }

    // After successful reconciliation, save new state
    save_fingerprints(vault_path, current)?;

    Ok((added, deleted, modified))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    use crate::db::Database;

    #[test]
    fn test_index_repair_service_deletion() {
        let dir = tempdir().unwrap();
        let vault_path = dir.path();
        
        fs::create_dir_all(vault_path.join(".mujeos")).unwrap();
        
        // Setup DB
        let mut db = Database::init(vault_path).unwrap();

        // Create file A
        let file_a_path = vault_path.join("TestFileA.md");
        fs::write(&file_a_path, "Hello A").unwrap();
        
        // Mock DB Index for File A
        db.conn.execute("INSERT INTO files (id, path, filename, extension, is_directory) VALUES ('123', 'TestFileA.md', 'TestFileA.md', 'md', false)", []).unwrap();
        
        // Save fingerprints
        let current_fps = get_current_fingerprints(vault_path).unwrap();
        save_fingerprints(vault_path, current_fps).unwrap();

        // 3. Delete file A directly from file system
        fs::remove_file(&file_a_path).unwrap();

        // 4. Simulate app restart & Reconcile
        let (added, deleted, modified) = reconcile_vault(&mut db.conn, vault_path).unwrap();

        // Prove output diff
        assert_eq!(deleted, vec!["TestFileA.md"]);
        
        // Prove IndexRepairService (Database deletion) worked!
        let count_files: i32 = db.conn.query_row("SELECT COUNT(*) FROM files WHERE path = 'TestFileA.md'", [], |row| row.get(0)).unwrap();
        assert_eq!(count_files, 0, "File should have been deleted from files table!");

        let count_search: i32 = db.conn.query_row("SELECT COUNT(*) FROM file_search WHERE path = 'TestFileA.md'", [], |row| row.get(0)).unwrap();
        assert_eq!(count_search, 0, "File should have been deleted from file_search table!");

        let count_links: i32 = db.conn.query_row("SELECT COUNT(*) FROM file_links WHERE source_path = 'TestFileA.md'", [], |row| row.get(0)).unwrap();
        assert_eq!(count_links, 0, "File should have been deleted from file_links table!");
        
        println!("IndexRepairService successfully deleted orphaned file from ALL DB tables (files, file_search, file_links).");
    }

    #[test]
    fn test_index_repair_service_added_modified() {
        let dir = tempdir().unwrap();
        let vault_path = dir.path();
        fs::create_dir_all(vault_path.join(".mujeos")).unwrap();
        
        let mut db = Database::init(vault_path).unwrap();
        db.fts_enabled = true; // ensure FTS logic runs
        
        // Setup existing file (simulating it was already indexed)
        let file_b_path = vault_path.join("TestFileB.md");
        fs::write(&file_b_path, "Hello B").unwrap();
        crate::indexer::index_single_file_tx(&db.conn.transaction().unwrap(), vault_path, "TestFileB.md", true).unwrap();
        
        let current_fps = get_current_fingerprints(vault_path).unwrap();
        save_fingerprints(vault_path, current_fps).unwrap();

        // SCENARIO: File C is created externally
        let file_c_path = vault_path.join("TestFileC.md");
        fs::write(&file_c_path, "Content of C").unwrap();
        
        // SCENARIO: File B is modified externally (wait 1s to ensure mtime changes, or fake it)
        std::thread::sleep(std::time::Duration::from_millis(1000));
        fs::write(&file_b_path, "Content of B has changed").unwrap();

        // Reconcile
        let (added, deleted, modified) = reconcile_vault(&mut db.conn, vault_path).unwrap();

        assert_eq!(added, vec!["TestFileC.md"]);
        assert_eq!(modified, vec!["TestFileB.md"]);
        assert!(deleted.is_empty());

        // Prove Added DB Insert
        let count_c: i32 = db.conn.query_row("SELECT COUNT(*) FROM files WHERE path = 'TestFileC.md'", [], |row| row.get(0)).unwrap();
        assert_eq!(count_c, 1, "File C should have been ADDED to Database!");
        
        // Prove Modified DB Update
        let content_b: String = db.conn.query_row("SELECT content FROM file_search WHERE path = 'TestFileB.md'", [], |row| row.get(0)).unwrap();
        assert_eq!(content_b, "Content of B has changed", "File B should have been MODIFIED in file_search table!");
    }

    #[test]
    fn test_integration_reconciliation() {
        let dir = tempdir().unwrap();
        let vault_path = dir.path();

        // 1. Create file in vault folder actual
        let file_a_path = vault_path.join("TestFileA.md");
        fs::write(&file_a_path, "Hello A").unwrap();
        
        let file_b_path = vault_path.join("TestFileB.md");
        fs::write(&file_b_path, "Hello B").unwrap();

        // Simulate app start - get current and save
        let current_fps = get_current_fingerprints(vault_path).unwrap();
        save_fingerprints(vault_path, current_fps.clone()).unwrap();

        // 2. Restart app (simulated by dropping memory context)
        // 3. Delete file A from file system actually
        fs::remove_file(&file_a_path).unwrap();
        
        // Also let's modify file B actually
        std::thread::sleep(std::time::Duration::from_secs(1)); // Make sure mtime changes
        fs::write(&file_b_path, "Hello B Modified").unwrap();
        
        // Also let's create file C actually
        let file_c_path = vault_path.join("TestFileC.md");
        fs::write(&file_c_path, "Hello C").unwrap();

        // 4. Buka aplikasi lagi (simulate app start)
        let saved = get_saved_fingerprints(vault_path).unwrap();
        let current = get_current_fingerprints(vault_path).unwrap();

        // Diffing algorithm (simulating what TS or Rust will do)
        let mut added = Vec::new();
        let mut deleted = Vec::new();
        let mut modified = Vec::new();

        for curr in &current {
            if let Some(s) = saved.iter().find(|x| x.path == curr.path) {
                if s.size != curr.size || s.modified_time != curr.modified_time {
                    modified.push(curr.path.clone());
                }
            } else {
                added.push(curr.path.clone());
            }
        }

        for s in &saved {
            if !current.iter().any(|x| x.path == s.path) {
                deleted.push(s.path.clone());
            }
        }

        // Tunjukkan console.table
        println!("-----------------------------------------------------------");
        println!("| Result   | Path                 | Status                |");
        println!("-----------------------------------------------------------");
        for a in &added {
            println!("| Diff     | {:<20} | {:<21} |", a, "ADDED");
        }
        for d in &deleted {
            println!("| Diff     | {:<20} | {:<21} |", d, "DELETED");
        }
        for m in &modified {
            println!("| Diff     | {:<20} | {:<21} |", m, "MODIFIED");
        }
        println!("-----------------------------------------------------------");

        assert_eq!(added, vec!["TestFileC.md"]);
        assert_eq!(deleted, vec!["TestFileA.md"]);
        assert_eq!(modified, vec!["TestFileB.md"]);
    }

    #[test]
    fn test_corrupt_fingerprints_recovery() {
        let dir = tempdir().unwrap();
        let vault_path = dir.path();
        let zee_dir = vault_path.join(".zeevault");
        fs::create_dir_all(&zee_dir).unwrap();
        let fp_path = zee_dir.join("fingerprints.json");

        // 1. Rusak fingerprints.json secara manual (isi dengan invalid JSON)
        fs::write(&fp_path, "{ broken_json: [").unwrap();

        // 2. Buka aplikasi lagi (simulate get_saved_fingerprints)
        let saved = get_saved_fingerprints(vault_path).unwrap();

        // 3. Tunjukkan mitigasi berjalan bukan crash
        assert_eq!(saved.len(), 0, "Corrupted JSON should be gracefully handled as empty array");
        assert!(!fp_path.exists(), "Corrupted JSON file should be deleted automatically");
    }
}
