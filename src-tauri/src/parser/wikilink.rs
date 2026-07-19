use regex::Regex;
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq)]
pub enum LinkType {
    Wiki,
    Embed,
    Markdown,
}

impl LinkType {
    pub fn to_string(&self) -> String {
        match self {
            LinkType::Wiki => "Wiki".to_string(),
            LinkType::Embed => "Embed".to_string(),
            LinkType::Markdown => "Markdown".to_string(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ParsedLink {
    pub raw_target: String,
    pub target_title: String,
    pub alias: Option<String>,
    pub link_type: LinkType,
}

fn wiki_link_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(!?)\[\[([^\]]+)\]\]").unwrap())
}

fn md_link_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"(?P<is_embed>!?)\[(?P<alias>[^\]]+)\]\((?P<url>[^\)]+)\)").unwrap())
}

pub fn parse_links(content: &str) -> Vec<ParsedLink> {
    let mut links = Vec::new();

    for cap in wiki_link_re().captures_iter(content) {
        let is_embed = &cap[1] == "!";
        let inner_text = &cap[2];

        let link_type = if is_embed { LinkType::Embed } else { LinkType::Wiki };

        let (raw_target, alias) = if let Some((target, alias_text)) = inner_text.split_once('|') {
            (target.trim().to_string(), Some(alias_text.trim().to_string()))
        } else {
            (inner_text.trim().to_string(), None)
        };

        let target_title = extract_title(&raw_target);

        links.push(ParsedLink {
            raw_target,
            target_title,
            alias,
            link_type,
        });
    }

    for cap in md_link_re().captures_iter(content) {
        let is_embed = &cap["is_embed"] == "!";
        let alias_text = &cap["alias"];
        let url = &cap["url"];

        if url.starts_with("http://") || url.starts_with("https://") {
            continue;
        }

        let link_type = if is_embed { LinkType::Embed } else { LinkType::Markdown };
        let raw_target = url.trim().to_string();
        let target_title = extract_title(&raw_target);
        
        let alias = if alias_text.trim().is_empty() {
            None
        } else {
            Some(alias_text.trim().to_string())
        };

        links.push(ParsedLink {
            raw_target,
            target_title,
            alias,
            link_type,
        });
    }

    links
}

fn extract_title(raw_target: &str) -> String {
    let path = std::path::Path::new(raw_target);
    path.file_stem()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}
