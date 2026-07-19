export interface ParsedWikiLink {
    raw: string; // The full string e.g. "[[Note#Heading|Alias]]"
    isEmbed: boolean; // True if starts with !
    target: string; // "Note"
    heading?: string; // "Heading"
    block?: string; // "Block"
    alias?: string; // "Alias"
    index: number;
    length: number;
}

// Matches ![[target#heading^block|alias]]
// Target, heading, block, and alias are all optional/combinations
// target: ([^#^\|\]]+)
// heading: (?:#([^#^\|\]]+))?
// block: (?:\^([^\|\]]+))?
// alias: (?:\|([^\]]+))?
const WIKI_LINK_REGEX = /(!?)\[\[([^#^\|\]]+)(?:#([^#^\|\]]+))?(?:\^([^\|\]]+))?(?:\|([^\]]+))?\]\]/g;

export class WikiLinkParser {
    /**
     * Parses all WikiLinks in a given string.
     * Note: This function parses blindly. In the editor, AST filtering (ignoring code blocks, etc.)
     * must be applied by checking the position against the syntax tree.
     */
    static parse(text: string): ParsedWikiLink[] {
        const links: ParsedWikiLink[] = [];
        let match;
        
        WIKI_LINK_REGEX.lastIndex = 0; // Reset just in case
        
        while ((match = WIKI_LINK_REGEX.exec(text)) !== null) {
            const raw = match[0];
            const isEmbed = match[1] === '!';
            const target = match[2]?.trim() || '';
            const heading = match[3]?.trim();
            const block = match[4]?.trim();
            const alias = match[5]?.trim();
            
            // Check for escaped brackets before the match. (A rough check, better done in CM)
            // But for simple string parsing, we'll just return it.
            
            links.push({
                raw,
                isEmbed,
                target,
                heading: heading || undefined,
                block: block || undefined,
                alias: alias || undefined,
                index: match.index,
                length: raw.length
            });
        }
        
        return links;
    }
}
