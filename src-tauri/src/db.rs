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

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;

        if version == 0 {
            // Initial schema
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
            conn.execute_batch("PRAGMA user_version = 1;")?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 1 {
            // Version 1 -> 2: Add Workspace Intelligence metadata
            conn.execute_batch(
                "ALTER TABLE files ADD COLUMN file_size INTEGER;
                 ALTER TABLE files ADD COLUMN created_at DATETIME;
                 ALTER TABLE files ADD COLUMN modified_at DATETIME;
                 ALTER TABLE files ADD COLUMN mime_type TEXT;
                 ALTER TABLE files ADD COLUMN is_hidden BOOLEAN NOT NULL DEFAULT 0;
                 ALTER TABLE files ADD COLUMN is_readonly BOOLEAN NOT NULL DEFAULT 0;
                 PRAGMA user_version = 2;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 2 {
            // Version 2 -> 3: Add Tags and Custom Metadata
            conn.execute_batch(
                "ALTER TABLE files ADD COLUMN tags TEXT;
                 ALTER TABLE files ADD COLUMN custom_metadata TEXT;
                 PRAGMA user_version = 3;",
            )?;
        }

        Ok(Database { conn })
    }
}
