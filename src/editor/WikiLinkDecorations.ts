import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { WikiLinkParser } from './WikiLinkParser';
import { WikiLinkProvider } from './WikiLinkProvider';

class WikiLinkDecorationsPlugin {
    decorations: DecorationSet;
    private provider: WikiLinkProvider;
    private activeChecks = new Map<string, boolean>();

    constructor(view: EditorView, provider: WikiLinkProvider) {
        this.provider = provider;
        this.decorations = this.buildDecorations(view);
    }

    update(update: ViewUpdate) {
        if (update.docChanged || update.viewportChanged) {
            this.decorations = this.buildDecorations(update.view);
        }
    }

    buildDecorations(view: EditorView) {
        const builder = new RangeSetBuilder<Decoration>();
        const tree = syntaxTree(view.state);
        
        for (let { from, to } of view.visibleRanges) {
            // Find all text blocks in the visible range
            const text = view.state.doc.sliceString(from, to);
            const links = WikiLinkParser.parse(text);

            for (const link of links) {
                const absStart = from + link.index;
                const absEnd = absStart + link.length;

                // Check AST to ensure we are not in a code block
                let inCode = false;
                tree.iterate({
                    from: absStart,
                    to: absEnd,
                    enter: (node) => {
                        if (node.name === 'FencedCode' || node.name === 'InlineCode' || node.name === 'HTMLBlock') {
                            inCode = true;
                            return false;
                        }
                    }
                });

                if (inCode) continue;

                // Async existence check side-effect
                if (!this.activeChecks.has(link.target)) {
                    this.activeChecks.set(link.target, true); // Optimistic initially
                    this.provider.exists(link.target).then(exists => {
                        if (this.activeChecks.get(link.target) !== exists) {
                            this.activeChecks.set(link.target, exists);
                            // Force a re-render by dispatching an empty transaction
                            view.dispatch({});
                        }
                    });
                }

                const isResolved = this.activeChecks.get(link.target) ?? true;
                
                const className = `cm-wikilink ${isResolved ? 'cm-wikilink-resolved' : 'cm-wikilink-unresolved'}`;
                const deco = Decoration.mark({
                    class: className,
                    attributes: {
                        'data-target': link.target,
                        'data-heading': link.heading || '',
                        'data-block': link.block || '',
                        'data-alias': link.alias || ''
                    }
                });

                builder.add(absStart, absEnd, deco);
            }
        }
        return builder.finish();
    }
}

export function wikiLinkDecorations(provider: WikiLinkProvider) {
    return ViewPlugin.define(view => new WikiLinkDecorationsPlugin(view, provider), {
        decorations: v => v.decorations
    });
}
