import { CompletionContext, CompletionResult, Completion, autocompletion } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { WikiLinkProvider } from './WikiLinkProvider';

export function wikiLinkAutocomplete(provider: WikiLinkProvider) {
    return autocompletion({
        override: [
            async (context: CompletionContext): Promise<CompletionResult | null> => {
                const nodeBefore = syntaxTree(context.state).resolveInner(context.pos, -1);
                
                // Do not autocomplete inside code blocks
                if (nodeBefore.name === 'FencedCode' || nodeBefore.name === 'InlineCode') {
                    return null;
                }

                // Match [[...
                const word = context.matchBefore(/\[\[([^\]]*)/);
                if (!word) return null;

                // Strip the [[
                const query = word.text.slice(2);
                
                // If contains #, autocomplete headings instead
                if (query.includes('#')) {
                    const [target, headingQuery] = query.split('#');
                    try {
                        const headings = await provider.headings(target);
                        const options: Completion[] = headings
                            .filter(h => h.toLowerCase().includes((headingQuery || '').toLowerCase()))
                            .map(h => ({
                                label: h,
                                type: 'keyword',
                                detail: 'Heading',
                                apply: h
                            }));
                            
                        return {
                            from: word.from + 2 + target.length + 1,
                            options,
                            validFor: /^[^\]]*$/
                        };
                    } catch (e) {
                        return null;
                    }
                }
                
                // If contains |, autocomplete is alias (don't suggest)
                if (query.includes('|') || query.includes('^')) {
                    return null;
                }

                // Autocomplete files
                try {
                    const suggestions = await provider.autocomplete(query);
                    const options: Completion[] = suggestions.map(s => ({
                        label: s.filename,
                        detail: s.path !== s.filename ? s.path : undefined,
                        type: 'text',
                        apply: s.path // if duplicated, inserts full contextual path
                    }));

                    return {
                        from: word.from + 2,
                        options,
                        validFor: /^[^#\|\]]*$/
                    };
                } catch (e) {
                    console.error('Autocomplete error', e);
                    return null;
                }
            }
        ]
    });
}
