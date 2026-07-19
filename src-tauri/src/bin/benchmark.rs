use rusqlite::Connection;
use std::time::Instant;
use uuid::Uuid;

fn main() {
    let temp_dir = std::env::temp_dir().join("zeevault_benchmark");
    std::fs::create_dir_all(&temp_dir).unwrap();
    let db_path = temp_dir.join("metadata.sqlite");
    
    // Clear old
    if db_path.exists() {
        std::fs::remove_file(&db_path).unwrap();
    }

    let mut conn = Connection::open(&db_path).unwrap();
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         CREATE TABLE files (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL UNIQUE,
            filename TEXT NOT NULL,
            extension TEXT,
            last_modified DATETIME,
            is_directory BOOLEAN NOT NULL DEFAULT 0
         );
         CREATE TABLE file_links (
            source_path TEXT NOT NULL,
            target_path TEXT,
            target_title TEXT,
            link_type TEXT NOT NULL
         );
         CREATE VIRTUAL TABLE file_search USING fts5(
            id UNINDEXED,
            path,
            filename,
            content,
            tags
         );"
    ).unwrap();

    let counts = [10, 100, 1000, 10000, 100000];

    for &count in &counts {
        println!("--- Benchmarking with {} notes ---", count);
        
        let tx = conn.transaction().unwrap();
        for i in 0..count {
            let id = Uuid::new_v4().to_string();
            let path = format!("note_{}.md", i);
            let filename = format!("note_{}", i);
            let content = format!("This is a test note number {} with some keyword_search_term", i);
            
            tx.execute(
                "INSERT INTO files (id, path, filename, extension, is_directory) VALUES (?1, ?2, ?3, 'md', 0)",
                (&id, &path, &filename)
            ).unwrap();

            tx.execute(
                "INSERT INTO file_search (id, path, filename, content) VALUES (?1, ?2, ?3, ?4)",
                (&id, &path, &filename, &content)
            ).unwrap();
            
            if i > 0 {
                let target_path = format!("note_{}.md", i - 1);
                tx.execute(
                    "INSERT INTO file_links (source_path, target_path, link_type) VALUES (?1, ?2, 'wikilink')",
                    (&path, &target_path)
                ).unwrap();
            }
        }
        tx.commit().unwrap();

        // 1. Search Latency
        let start = Instant::now();
        let mut stmt = conn.prepare("SELECT id, filename, snippet(file_search, 3, '<b>', '</b>', '...', 10) as snippet FROM file_search WHERE content MATCH ? LIMIT 10").unwrap();
        let _rows: Vec<_> = stmt.query_map(["keyword_search_term"], |row| {
            let id: String = row.get(0)?;
            Ok(id)
        }).unwrap().collect();
        println!("Search latency: {:?}", start.elapsed());

        // 2. Graph Generation
        let start = Instant::now();
        let mut stmt = conn.prepare("SELECT id, path, filename FROM files").unwrap();
        let _nodes: Vec<_> = stmt.query_map([], |row| {
            let id: String = row.get(0)?;
            Ok(id)
        }).unwrap().collect();

        let mut stmt = conn.prepare("SELECT source_path, target_path FROM file_links WHERE target_path IS NOT NULL").unwrap();
        let _edges: Vec<_> = stmt.query_map([], |row| {
            let source: String = row.get(0)?;
            Ok(source)
        }).unwrap().collect();
        println!("Graph extraction latency: {:?}", start.elapsed());
        
        // Clean up for next run
        conn.execute_batch("DELETE FROM files; DELETE FROM file_search; DELETE FROM file_links;").unwrap();
    }
}
