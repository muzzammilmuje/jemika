use rusqlite::{Connection, Result};
use std::path::Path;

pub const SEARCH_ENGINE_VERSION: i32 = 1;

pub struct Database {
    pub conn: Connection,
    pub fts_enabled: bool,
    pub vault_path: std::path::PathBuf,
    pub needs_reindex: bool,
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

        // Check if FTS5 is available
        let is_fts5_available: i32 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_compile_options WHERE compile_options LIKE 'ENABLE_FTS5'",
            [],
            |row| row.get(0),
        ).unwrap_or(0);
        
        // If not found in compile options (sometimes dynamically loaded), try creating a dummy table in memory
        let fts_enabled = if is_fts5_available > 0 {
            true
        } else {
            let ok = conn.execute("CREATE VIRTUAL TABLE temp.fts5_test USING fts5(col)", []).is_ok();
            if ok {
                let _ = conn.execute("DROP TABLE temp.fts5_test", []);
            }
            ok
        };

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 3 {
            // Version 3 -> 4: FTS Search table
            if fts_enabled {
                conn.execute_batch(
                    "CREATE VIRTUAL TABLE IF NOT EXISTS file_search USING fts5(
                        id UNINDEXED,
                        path,
                        filename,
                        content,
                        tags,
                        custom_metadata,
                        tokenize = 'unicode61'
                    );
                     PRAGMA user_version = 4;",
                )?;
            } else {
                // Skip creating FTS table but still upgrade version
                conn.execute_batch("PRAGMA user_version = 4;")?;
            }
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 4 {
            // Version 4 -> 5: file_links and extra metadata columns
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS file_links (
                    id INTEGER PRIMARY KEY,
                    source_path TEXT NOT NULL,
                    target_path TEXT NOT NULL,
                    link_type TEXT,
                    created_at INTEGER,
                    updated_at INTEGER
                 );
                 CREATE INDEX IF NOT EXISTS idx_file_links_source ON file_links(source_path);
                 CREATE INDEX IF NOT EXISTS idx_file_links_target ON file_links(target_path);

                 ALTER TABLE files ADD COLUMN word_count INTEGER DEFAULT 0;
                 ALTER TABLE files ADD COLUMN reading_time INTEGER DEFAULT 0;
                 ALTER TABLE files ADD COLUMN link_count INTEGER DEFAULT 0;
                 PRAGMA user_version = 5;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 5 {
            // Version 5 -> 6: Recreate file_links for Sprint 10 Architecture
            conn.execute_batch(
                "DROP TABLE IF EXISTS file_links;
                 CREATE TABLE file_links (
                    id INTEGER PRIMARY KEY,
                    source_path TEXT NOT NULL,
                    raw_target TEXT NOT NULL,
                    target_title TEXT NOT NULL,
                    target_path TEXT,
                    alias TEXT,
                    link_type TEXT NOT NULL,
                    created_at INTEGER,
                    updated_at INTEGER,
                    UNIQUE(source_path, raw_target, link_type)
                 );
                 CREATE INDEX IF NOT EXISTS idx_file_links_source ON file_links(source_path);
                 CREATE INDEX IF NOT EXISTS idx_file_links_target_path ON file_links(target_path);
                 CREATE INDEX IF NOT EXISTS idx_file_links_target_title ON file_links(target_title);
                 PRAGMA user_version = 6;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 6 {
            // Version 6 -> 7: Add filename index for fast autocomplete
            conn.execute_batch(
                "CREATE INDEX IF NOT EXISTS idx_files_filename ON files(filename);
                 PRAGMA user_version = 7;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 7 {
            // Version 7 -> 8: Add templates and workspace_state for Sprint 13
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS templates (
                    id TEXT PRIMARY KEY,
                    vault_id TEXT,
                    name TEXT NOT NULL,
                    path TEXT NOT NULL UNIQUE,
                    created_at DATETIME,
                    updated_at DATETIME
                 );
                 
                 CREATE TABLE IF NOT EXISTS workspace_state (
                    id TEXT PRIMARY KEY,
                    vault_id TEXT UNIQUE,
                    active_file TEXT,
                    open_files_json TEXT NOT NULL,
                    cursor_state_json TEXT NOT NULL,
                    updated_at DATETIME
                 );
                 PRAGMA user_version = 8;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 8 {
            // Version 8 -> 9: Add scroll_state_json to workspace_state
            conn.execute_batch(
                "ALTER TABLE workspace_state ADD COLUMN scroll_state_json TEXT NOT NULL DEFAULT '{}';
                 PRAGMA user_version = 9;",
            )?;
        }

        let version: i32 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version == 9 {
            // Version 9 -> 10: Sprint 24 - Embedding storage for semantic intelligence
            conn.execute_batch(
                "CREATE TABLE IF NOT EXISTS embeddings (
                    id TEXT PRIMARY KEY,
                    chunk_id TEXT NOT NULL,
                    document_path TEXT NOT NULL,
                    model TEXT NOT NULL,
                    dimension INTEGER NOT NULL,
                    vector BLOB NOT NULL,
                    fingerprint TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    UNIQUE(chunk_id, model)
                );
                CREATE INDEX IF NOT EXISTS idx_embeddings_chunk ON embeddings(chunk_id);
                CREATE INDEX IF NOT EXISTS idx_embeddings_document ON embeddings(document_path);
                CREATE INDEX IF NOT EXISTS idx_embeddings_fingerprint ON embeddings(fingerprint);
                PRAGMA user_version = 10;",
            )?;
        }

        // Just in case we upgraded to 4 previously on a machine with FTS5, but now we don't have it
        if version >= 4 && !fts_enabled {
            println!("Warning: Database expects FTS5 but it is not available.");
        }

        // Search engine version tracking
        let mut needs_reindex = false;
        let stored_search_engine_version: rusqlite::Result<String> = conn.query_row(
            "SELECT value_json FROM settings WHERE key = 'search_engine_version'",
            [],
            |row| row.get(0)
        );

        let stored_version = stored_search_engine_version
            .ok()
            .and_then(|v| v.parse::<i32>().ok())
            .unwrap_or(0);

        if stored_version != SEARCH_ENGINE_VERSION {
            needs_reindex = true;
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value_json) VALUES ('search_engine_version', ?1)",
                rusqlite::params![SEARCH_ENGINE_VERSION.to_string()],
            )?;
        }

        Ok(Database { 
            conn, 
            fts_enabled,
            vault_path: vault_path.to_path_buf(),
            needs_reindex,
        })
    }
}
