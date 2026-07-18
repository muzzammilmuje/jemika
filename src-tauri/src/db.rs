use rusqlite::{Connection, Result};
use std::path::Path;

pub struct Database {
    pub conn: Connection,
}

impl Database {
    pub fn init(vault_path: &Path) -> Result<Self> {
        let db_path = vault_path.join(".mujeos").join("metadata.sqlite");
        
        let conn = Connection::open(&db_path)?;
        
        // Use WAL mode for better concurrency and performance
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;",
        )?;

        // Create Schema
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS files (
                id TEXT PRIMARY KEY,
                path TEXT NOT NULL UNIQUE,
                filename TEXT NOT NULL,
                extension TEXT,
                last_modified DATETIME,
                is_directory BOOLEAN NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS workspace (
                id TEXT PRIMARY KEY,
                workspace_name TEXT NOT NULL,
                layout_json TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS recent_files (
                path TEXT PRIMARY KEY,
                accessed_at DATETIME NOT NULL
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL
            );
            
            CREATE INDEX IF NOT EXISTS idx_files_path ON files(path);
            CREATE INDEX IF NOT EXISTS idx_recent_files_accessed ON recent_files(accessed_at DESC);
            "
        )?;

        Ok(Database { conn })
    }
}
