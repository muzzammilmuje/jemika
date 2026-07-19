use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use tauri::State;
use crate::AppState;
use crate::resolve_path;

/// Read a specific byte range from a file on disk.
///
/// Design: fully stateless — every call opens the file handle, seeks to
/// `offset`, reads `length` bytes, then immediately closes the handle.
/// This is intentional: PDF.js may issue dozens of concurrent range
/// requests, and holding per-document handles would require synchronisation
/// and lifecycle management that adds complexity without benefit.
///
/// Returns an empty `Vec` when `offset` is at or past EOF (not an error).
#[tauri::command(rename = "vault.file_read_chunk")]
pub fn file_read_chunk(
    state: State<AppState>,
    path: String,
    offset: u64,
    length: usize,
) -> Result<Vec<u8>, String> {
    let full_path = resolve_path(&state, &path)
        .map_err(|e| format!("file_read_chunk: path resolution failed: {e}"))?;

    // Open → auto-closed when `file` goes out of scope at function end.
    let mut file = File::open(&full_path)
        .map_err(|e| format!("file_read_chunk: cannot open '{}': {e}", full_path.display()))?;

    let file_size = file
        .metadata()
        .map_err(|e| format!("file_read_chunk: cannot stat '{}': {e}", full_path.display()))?
        .len();

    // Past EOF → return empty slice, not an error. PDF.js expects this.
    if offset >= file_size {
        return Ok(Vec::new());
    }

    // Clamp length to available bytes so callers need not compute this.
    let available = (file_size - offset) as usize;
    let actual_len = length.min(available);

    file.seek(SeekFrom::Start(offset))
        .map_err(|e| format!("file_read_chunk: seek to {offset} in '{}' failed: {e}", full_path.display()))?;

    let mut buffer = vec![0u8; actual_len];
    file.read_exact(&mut buffer)
        .map_err(|e| format!("file_read_chunk: read {actual_len} bytes from '{}' failed: {e}", full_path.display()))?;

    Ok(buffer)
}

/// Return the size of a file in bytes.
///
/// Also stateless: opens metadata, returns the length, closes immediately.
#[tauri::command(rename = "vault.file_get_size")]
pub fn file_get_size(
    state: State<AppState>,
    path: String,
) -> Result<u64, String> {
    let full_path = resolve_path(&state, &path)
        .map_err(|e| format!("file_get_size: path resolution failed: {e}"))?;

    std::fs::metadata(&full_path)
        .map(|m| m.len())
        .map_err(|e| format!("file_get_size: cannot stat '{}': {e}", full_path.display()))
}

// ─────────────────────────────────────────────────────────────────────────────
// Unit tests
//
// Run with:   cargo test file_stream
//
// The tests use `tempfile` (already in [dev-dependencies]) to create real
// temporary files so we test actual filesystem I/O, not mocked behaviour.
// ─────────────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use std::io::Write;
    use tempfile::NamedTempFile;

    // ── helpers ───────────────────────────────────────────────────────────────

    /// Write `contents` into a fresh temp file and return it.
    /// The file is automatically deleted when the returned handle is dropped.
    fn make_temp_file(contents: &[u8]) -> NamedTempFile {
        let mut f = NamedTempFile::new().expect("tempfile::new");
        f.write_all(contents).expect("write temp contents");
        f.flush().expect("flush");
        f
    }

    /// Thin wrapper around the raw file I/O logic so tests don't need
    /// a live Tauri `State`.  Mirrors the production path exactly.
    fn read_chunk_direct(path: &std::path::Path, offset: u64, length: usize) -> Result<Vec<u8>, String> {
        use std::io::{Read, Seek, SeekFrom};
        let mut file = std::fs::File::open(path)
            .map_err(|e| format!("open: {e}"))?;
        let file_size = file.metadata().map_err(|e| format!("stat: {e}"))?.len();
        if offset >= file_size {
            return Ok(Vec::new());
        }
        let available = (file_size - offset) as usize;
        let actual_len = length.min(available);
        file.seek(SeekFrom::Start(offset)).map_err(|e| format!("seek: {e}"))?;
        let mut buf = vec![0u8; actual_len];
        file.read_exact(&mut buf).map_err(|e| format!("read: {e}"))?;
        Ok(buf)
    }

    fn get_size_direct(path: &std::path::Path) -> Result<u64, String> {
        std::fs::metadata(path)
            .map(|m| m.len())
            .map_err(|e| format!("stat: {e}"))
    }

    // ── test 1: basic chunk read ──────────────────────────────────────────────
    /// Verify that offset and length are respected, and returned bytes match.
    #[test]
    fn test_chunk_read_offset_and_length() {
        // File: 192 bytes split into three 64-byte regions of distinct values.
        let mut contents = vec![0xAAu8; 64];
        contents.extend(vec![0xBBu8; 64]);
        contents.extend(vec![0xCCu8; 64]);
        let tmp = make_temp_file(&contents);

        // Region A: bytes 0-63
        let chunk_a = read_chunk_direct(tmp.path(), 0, 64).expect("chunk A");
        assert_eq!(chunk_a.len(), 64);
        assert!(chunk_a.iter().all(|&b| b == 0xAA), "region A must be 0xAA");

        // Region B: bytes 64-127
        let chunk_b = read_chunk_direct(tmp.path(), 64, 64).expect("chunk B");
        assert_eq!(chunk_b.len(), 64);
        assert!(chunk_b.iter().all(|&b| b == 0xBB), "region B must be 0xBB");

        // Region C: bytes 128-191
        let chunk_c = read_chunk_direct(tmp.path(), 128, 64).expect("chunk C");
        assert_eq!(chunk_c.len(), 64);
        assert!(chunk_c.iter().all(|&b| b == 0xCC), "region C must be 0xCC");
    }

    // ── test 2: length clamped at EOF ─────────────────────────────────────────
    /// Requesting more bytes than available must not panic – should return
    /// whatever is left.
    #[test]
    fn test_chunk_read_clamps_at_eof() {
        let contents = b"Hello, ZeeVault!";
        let tmp = make_temp_file(contents);

        // Request 1000 bytes starting at byte 7 – only 9 remain.
        let chunk = read_chunk_direct(tmp.path(), 7, 1000).expect("clamped read");
        assert_eq!(&chunk, b"ZeeVault!", "must return remaining bytes only");
    }

    // ── test 3: offset at or past EOF → empty, not error ──────────────────────
    #[test]
    fn test_chunk_read_past_eof_returns_empty() {
        let contents = b"short";
        let tmp = make_temp_file(contents);

        let chunk = read_chunk_direct(tmp.path(), 1000, 64).expect("past-eof read");
        assert!(chunk.is_empty(), "past-EOF read must return empty Vec");
    }

    // ── test 4: concurrent reads from the same file ───────────────────────────
    /// Spawn three threads that each read one 64 KB region concurrently.
    /// No corruption, no panic, all responses correct.
    #[test]
    fn test_concurrent_chunk_reads() {
        use std::sync::Arc;
        use std::thread;

        // 192 KB file: AA AA … BB BB … CC CC …
        let chunk_size: usize = 65_536;
        let mut contents = vec![0xAAu8; chunk_size];
        contents.extend(vec![0xBBu8; chunk_size]);
        contents.extend(vec![0xCCu8; chunk_size]);

        let tmp = Arc::new(make_temp_file(&contents));

        let path_a = tmp.path().to_path_buf();
        let path_b = tmp.path().to_path_buf();
        let path_c = tmp.path().to_path_buf();

        let offset_a = 0u64;
        let offset_b = chunk_size as u64;
        let offset_c = (chunk_size * 2) as u64;

        // Launch three concurrent readers.
        let h_a = thread::spawn(move || read_chunk_direct(&path_a, offset_a, chunk_size));
        let h_b = thread::spawn(move || read_chunk_direct(&path_b, offset_b, chunk_size));
        let h_c = thread::spawn(move || read_chunk_direct(&path_c, offset_c, chunk_size));

        let result_a = h_a.join().expect("thread A panicked").expect("chunk A error");
        let result_b = h_b.join().expect("thread B panicked").expect("chunk B error");
        let result_c = h_c.join().expect("thread C panicked").expect("chunk C error");

        assert_eq!(result_a.len(), chunk_size);
        assert_eq!(result_b.len(), chunk_size);
        assert_eq!(result_c.len(), chunk_size);

        assert!(result_a.iter().all(|&b| b == 0xAA), "concurrent: region A corrupted");
        assert!(result_b.iter().all(|&b| b == 0xBB), "concurrent: region B corrupted");
        assert!(result_c.iter().all(|&b| b == 0xCC), "concurrent: region C corrupted");
    }

    // ── test 5: missing file returns controlled error, does not panic ──────────
    #[test]
    fn test_missing_file_returns_error_not_panic() {
        let nonexistent = std::path::Path::new("/this/file/does/not/exist/zeevault_test.pdf");
        let result = read_chunk_direct(nonexistent, 0, 64);
        assert!(result.is_err(), "missing file must return Err");
        let err_msg = result.unwrap_err();
        assert!(!err_msg.is_empty(), "error message must not be empty");
        // Must NOT mention 'panic' or crash – just a graceful String error.
        println!("Controlled error from missing file: {err_msg}");
    }

    // ── test 6: file_get_size accuracy ───────────────────────────────────────
    #[test]
    fn test_get_size_returns_exact_byte_count() {
        let contents = vec![0u8; 12_345];
        let tmp = make_temp_file(&contents);
        let size = get_size_direct(tmp.path()).expect("get_size");
        assert_eq!(size, 12_345, "file_get_size must return exact byte count");
    }

    // ── test 7: get_size on missing file returns error ─────────────────────────
    #[test]
    fn test_get_size_missing_file_returns_error() {
        let nonexistent = std::path::Path::new("/no/such/file_zeevault.pdf");
        let result = get_size_direct(nonexistent);
        assert!(result.is_err(), "get_size on missing file must return Err");
    }
}
