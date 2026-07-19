import { hoverTooltip, Tooltip } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { WikiLinkProvider } from './WikiLinkProvider';
import { WikiLinkParser } from './WikiLinkParser';

export function wikiLinkHover(provider: WikiLinkProvider) {
    return hoverTooltip(async (view, pos, side): Promise<Tooltip | null> => {
        const tree = syntaxTree(view.state);
        const node = tree.resolveInner(pos, side);
        
        // Ignore code blocks
        if (node.name === 'FencedCode' || node.name === 'InlineCode') {
            return null;
        }

        // We check the word or text under the cursor to see if it's inside a WikiLink
        // A simple way is to find the bounds of the [[ ]] around pos.
        const line = view.state.doc.lineAt(pos);
        const links = WikiLinkParser.parse(line.text);
        
        const lineOffset = pos - line.from;
        const activeLink = links.find(l => lineOffset >= l.index && lineOffset <= l.index + l.length);
        
        if (!activeLink) return null;

        try {
            const preview = await provider.preview(activeLink.target);
            
            return {
                pos: line.from + activeLink.index,
                end: line.from + activeLink.index + activeLink.length,
                above: true,
                create() {
                    const dom = document.createElement('div');
                    dom.className = 'cm-wikilink-hover';
                    
                    const title = document.createElement('strong');
                    title.textContent = preview.metadata.filename;
                    title.className = 'cm-wikilink-hover-title';
                    dom.appendChild(title);
                    
                    if (preview.snippet) {
                        const snippet = document.createElement('div');
                        snippet.className = 'cm-wikilink-hover-snippet';
                        snippet.textContent = preview.snippet.substring(0, 200) + (preview.snippet.length > 200 ? '...' : '');
                        dom.appendChild(snippet);
                    }
                    
                    return { dom };
                }
            };
        } catch (e) {
            return null;
        }
    });
}
