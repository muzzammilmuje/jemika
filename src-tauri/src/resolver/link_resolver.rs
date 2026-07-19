use crate::parser::wikilink::ParsedLink;
use rusqlite::Connection;
use std::path::Path;

#[derive(Debug, Clone)]
pub struct ResolvedLink {
    pub parsed: ParsedLink,
    pub resolved_path: Option<String>,
}

pub fn resolve_link(
    conn: &Connection,
    source_path: &str,
    parsed: ParsedLink,
) -> ResolvedLink {
    let raw_target = &parsed.raw_target;
    let _target_title = &parsed.target_title;

    let mut search_targets = vec![raw_target.clone()];
    if !raw_target.ends_with(".md") {
        search_targets.push(format!("{}.md", raw_target));
    }

    // 1. Exact path match
    for target in &search_targets {
        let count: i32 = conn.query_row(
            "SELECT COUNT(*) FROM files WHERE path = ?1",
            rusqlite::params![target],
            |row| row.get(0)
        ).unwrap_or(0);
        
        if count > 0 {
            return ResolvedLink {
                parsed,
                resolved_path: Some(target.clone()),
            };
        }
    }

    let mut candidates = Vec::new();
    
    let mut stmt = conn.prepare("SELECT path FROM files WHERE path LIKE ?1 OR path LIKE ?2").unwrap();
    let like1 = format!("%{}", search_targets[0]);
    let like2 = if search_targets.len() > 1 { format!("%{}", search_targets[1]) } else { format!("%{}", search_targets[0]) };
    
    let mut rows = stmt.query(rusqlite::params![like1, like2]).unwrap();
    while let Ok(Some(row)) = rows.next() {
        let path: String = row.get(0).unwrap();
        
        // Ensure strictly ends with one of the search targets
        for st in &search_targets {
            if path == *st || path.ends_with(&format!("/{}", st)) || path.ends_with(&format!("\\{}", st)) {
                candidates.push(path.clone());
                break; // Break inner loop, move to next row
            }
        }
    }

    // Unresolved
    if candidates.is_empty() {
        return ResolvedLink {
            parsed,
            resolved_path: None,
        };
    }

    // 4. Unique vault-wide match
    if candidates.len() == 1 {
        return ResolvedLink {
            parsed,
            resolved_path: Some(candidates.into_iter().next().unwrap()),
        };
    }

    // Multiple candidates. Apply priority rules.
    let source_dir = Path::new(source_path).parent().unwrap_or(Path::new(""));
    let mut best_candidate: Option<String> = None;
    let mut is_ambiguous = true;
    let mut min_distance = usize::MAX;

    // 2 & 3. Relative path match & Nearest ancestor match
    for candidate in &candidates {
        let cand_dir = Path::new(candidate).parent().unwrap_or(Path::new(""));
        let distance = calculate_distance(source_dir, cand_dir);
        
        if distance < min_distance {
            min_distance = distance;
            best_candidate = Some(candidate.clone());
            is_ambiguous = false;
        } else if distance == min_distance {
            is_ambiguous = true;
        }
    }

    if !is_ambiguous {
        return ResolvedLink {
            parsed,
            resolved_path: best_candidate,
        };
    }

    // Ambiguous (tied distance)
    ResolvedLink {
        parsed,
        resolved_path: None,
    }
}

fn calculate_distance(dir1: &Path, dir2: &Path) -> usize {
    let mut d1: Vec<&std::ffi::OsStr> = dir1.iter().collect();
    let mut d2: Vec<&std::ffi::OsStr> = dir2.iter().collect();
    
    if d1.len() == 1 && d1[0].is_empty() { d1.clear(); }
    if d2.len() == 1 && d2[0].is_empty() { d2.clear(); }

    let mut common_len = 0;
    for (c1, c2) in d1.iter().zip(d2.iter()) {
        if c1 == c2 {
            common_len += 1;
        } else {
            break;
        }
    }

    let dist1 = d1.len() - common_len;
    let dist2 = d2.len() - common_len;
    
    dist1 + dist2
}
