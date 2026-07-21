use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Mutex};
use tauri::State;

use crate::db::Database;

/// Represents a stored embedding record exchanged over IPC.
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct EmbeddingRecord {
    pub id: String,
    pub chunk_id: String,
    pub document_path: String,
    pub model: String,
    pub dimension: i32,
    /// Base64-encoded f32 vector (frontend encodes/decodes).
    pub vector_b64: String,
    pub fingerprint: String,
    pub created_at: i64,
}

// ── Serialization ──────────────────────────────────────────────────────────

pub struct EmbeddingSerializer;

impl EmbeddingSerializer {
    /// Convert Vec<f32> into Little Endian bytes for SQLite BLOB
    pub fn to_bytes(vector: &[f32]) -> Vec<u8> {
        let mut bytes = Vec::with_capacity(vector.len() * 4);
        for &val in vector {
            bytes.extend_from_slice(&val.to_le_bytes());
        }
        bytes
    }

    /// Convert Little Endian bytes from SQLite BLOB into Vec<f32>
    pub fn from_bytes(bytes: &[u8]) -> Result<Vec<f32>, String> {
        if bytes.len() % 4 != 0 {
            return Err("Vector BLOB length is not a multiple of 4".into());
        }
        let mut vector = Vec::with_capacity(bytes.len() / 4);
        for chunk in bytes.chunks_exact(4) {
            let arr = [chunk[0], chunk[1], chunk[2], chunk[3]];
            vector.push(f32::from_le_bytes(arr));
        }
        Ok(vector)
    }
}

// ── Helper: get DB arc from AppState ────────────────────────────────────────
fn get_db(state: &State<'_, crate::AppState>) -> Result<Arc<Mutex<Database>>, String> {
    state
        .db
        .lock()
        .map_err(|e| format!("Lock error: {}", e))?
        .clone()
        .ok_or_else(|| "Database not initialized".to_string())
}

// ── Tauri Commands ──────────────────────────────────────────────────────────

/// Store (upsert) an embedding record.
#[tauri::command(rename = "embedding.store")]
pub fn embedding_store(
    state: State<'_, crate::AppState>,
    record: EmbeddingRecord,
) -> Result<(), String> {
    let db_arc = get_db(&state)?;
    let db = db_arc.lock().map_err(|e| format!("DB lock: {}", e))?;

    let vector_bytes_b64 = base64_decode(&record.vector_b64)?;
    
    // Validate we can parse it as floats, though we just store the bytes directly here.
    // The frontend sends base64 encoded bytes (f32 LE). 
    // Wait, the requirement says "Vectors MUST be serialized explicitly: Vec<f32> -> Little Endian bytes -> SQLite BLOB. Do NOT rely on implicit serialization."
    // Let's decode the base64 from frontend, convert to Vec<f32>, and use our serializer just to be strictly compliant, 
    // even though the frontend might have already sent LE bytes. We'll treat the base64 as LE bytes from frontend,
    // convert it to Vec<f32> to validate, and back to bytes for storage using our serializer.
    let f32_vector = EmbeddingSerializer::from_bytes(&vector_bytes_b64)?;
    let sqlite_blob = EmbeddingSerializer::to_bytes(&f32_vector);

    db.conn
        .execute(
            "INSERT OR REPLACE INTO embeddings (id, chunk_id, document_path, model, dimension, vector, fingerprint, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                record.id,
                record.chunk_id,
                record.document_path,
                record.model,
                record.dimension,
                sqlite_blob,
                record.fingerprint,
                record.created_at,
            ],
        )
        .map_err(|e| format!("Failed to store embedding: {}", e))?;

    Ok(())
}

/// Retrieve an embedding by chunk_id and model.
#[tauri::command(rename = "embedding.get")]
pub fn embedding_get(
    state: State<'_, crate::AppState>,
    chunk_id: String,
    model: String,
) -> Result<Option<EmbeddingRecord>, String> {
    let db_arc = get_db(&state)?;
    let db = db_arc.lock().map_err(|e| format!("DB lock: {}", e))?;

    let mut stmt = db
        .conn
        .prepare(
            "SELECT id, chunk_id, document_path, model, dimension, vector, fingerprint, created_at
             FROM embeddings WHERE chunk_id = ?1 AND model = ?2 LIMIT 1",
        )
        .map_err(|e| format!("Prepare: {}", e))?;

    let result = stmt
        .query_row(params![chunk_id, model], |row| {
            let vector_blob: Vec<u8> = row.get(5)?;
            Ok(EmbeddingRecord {
                id: row.get(0)?,
                chunk_id: row.get(1)?,
                document_path: row.get(2)?,
                model: row.get(3)?,
                dimension: row.get(4)?,
                vector_b64: base64_encode(&vector_blob),
                fingerprint: row.get(6)?,
                created_at: row.get(7)?,
            })
        });

    match result {
        Ok(rec) => Ok(Some(rec)),
        Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
        Err(e) => Err(format!("Query error: {}", e)),
    }
}

/// Retrieve all embeddings for a document path.
#[tauri::command(rename = "embedding.getByDocument")]
pub fn embedding_get_by_document(
    state: State<'_, crate::AppState>,
    document_path: String,
) -> Result<Vec<EmbeddingRecord>, String> {
    let db_arc = get_db(&state)?;
    let db = db_arc.lock().map_err(|e| format!("DB lock: {}", e))?;

    let mut stmt = db
        .conn
        .prepare(
            "SELECT id, chunk_id, document_path, model, dimension, vector, fingerprint, created_at
             FROM embeddings WHERE document_path = ?1",
        )
        .map_err(|e| format!("Prepare: {}", e))?;

    let rows = stmt
        .query_map(params![document_path], |row| {
            let vector_blob: Vec<u8> = row.get(5)?;
            Ok(EmbeddingRecord {
                id: row.get(0)?,
                chunk_id: row.get(1)?,
                document_path: row.get(2)?,
                model: row.get(3)?,
                dimension: row.get(4)?,
                vector_b64: base64_encode(&vector_blob),
                fingerprint: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| format!("Query: {}", e))?;

    let mut records = Vec::new();
    for row in rows {
        records.push(row.map_err(|e| format!("Row: {}", e))?);
    }
    Ok(records)
}

/// Delete an embedding by chunk_id.
#[tauri::command(rename = "embedding.delete")]
pub fn embedding_delete(
    state: State<'_, crate::AppState>,
    chunk_id: String,
) -> Result<u64, String> {
    let db_arc = get_db(&state)?;
    let db = db_arc.lock().map_err(|e| format!("DB lock: {}", e))?;

    let count = db
        .conn
        .execute("DELETE FROM embeddings WHERE chunk_id = ?1", params![chunk_id])
        .map_err(|e| format!("Delete: {}", e))?;

    Ok(count as u64)
}

/// Delete all embeddings for a document.
#[tauri::command(rename = "embedding.deleteByDocument")]
pub fn embedding_delete_by_document(
    state: State<'_, crate::AppState>,
    document_path: String,
) -> Result<u64, String> {
    let db_arc = get_db(&state)?;
    let db = db_arc.lock().map_err(|e| format!("DB lock: {}", e))?;

    let count = db
        .conn
        .execute(
            "DELETE FROM embeddings WHERE document_path = ?1",
            params![document_path],
        )
        .map_err(|e| format!("Delete: {}", e))?;

    Ok(count as u64)
}

// ── Base64 helpers (minimal, no extra crate) ────────────────────────────────

const B64_CHARS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_encode(data: &[u8]) -> String {
    let mut result = String::with_capacity((data.len() + 2) / 3 * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        result.push(B64_CHARS[((triple >> 18) & 0x3F) as usize] as char);
        result.push(B64_CHARS[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            result.push(B64_CHARS[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
        if chunk.len() > 2 {
            result.push(B64_CHARS[(triple & 0x3F) as usize] as char);
        } else {
            result.push('=');
        }
    }
    result
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let input = input.trim_end_matches('=');
    let mut output = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for c in input.chars() {
        let val = match c {
            'A'..='Z' => c as u32 - 'A' as u32,
            'a'..='z' => c as u32 - 'a' as u32 + 26,
            '0'..='9' => c as u32 - '0' as u32 + 52,
            '+' => 62,
            '/' => 63,
            _ => return Err(format!("Invalid base64 character: {}", c)),
        };
        buf = (buf << 6) | val;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            output.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Ok(output)
}

// ── Tests ───────────────────────────────────────────────────────────────────
#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn setup_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE embeddings (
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
            CREATE INDEX idx_embeddings_chunk ON embeddings(chunk_id);
            CREATE INDEX idx_embeddings_document ON embeddings(document_path);
            CREATE INDEX idx_embeddings_fingerprint ON embeddings(fingerprint);",
        )
        .unwrap();
        conn
    }

    fn make_test_f32_vector(dims: usize) -> Vec<f32> {
        (0..dims).map(|i| i as f32 * 0.01).collect()
    }

    #[test]
    fn test_serializer_roundtrip() {
        let original = make_test_f32_vector(384);
        let bytes = EmbeddingSerializer::to_bytes(&original);
        let restored = EmbeddingSerializer::from_bytes(&bytes).unwrap();
        assert_eq!(original, restored);
    }

    #[test]
    fn test_store_and_retrieve() {
        let conn = setup_db();
        let f32_vec = make_test_f32_vector(384);
        let vector_bytes = EmbeddingSerializer::to_bytes(&f32_vec);

        conn.execute(
            "INSERT INTO embeddings (id, chunk_id, document_path, model, dimension, vector, fingerprint, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params!["emb-1", "chunk-1", "doc/test.pdf", "mock-384", 384, vector_bytes, "fp-abc", 1700000000i64],
        )
        .unwrap();

        let mut stmt = conn
            .prepare("SELECT vector FROM embeddings WHERE chunk_id = ?1 AND model = ?2")
            .unwrap();

        let blob: Vec<u8> = stmt
            .query_row(params!["chunk-1", "mock-384"], |row| row.get(0))
            .unwrap();

        let restored_f32 = EmbeddingSerializer::from_bytes(&blob).unwrap();
        assert_eq!(restored_f32, f32_vec);
    }
}
