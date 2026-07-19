import { Extension } from '@codemirror/state';
import { WikiLinkProvider } from './WikiLinkProvider';
import { wikiLinkAutocomplete } from './WikiLinkAutocomplete';
import { wikiLinkHover } from './WikiLinkHover';
import { wikiLinkDecorations } from './WikiLinkDecorations';
import { wikiLinkClick } from './WikiLinkClick';

export function wikiLinkExtensions(provider: WikiLinkProvider, activeFilePath: string): Extension[] {
    return [
        wikiLinkAutocomplete(provider),
        wikiLinkHover(provider),
        wikiLinkDecorations(provider),
        wikiLinkClick(provider, activeFilePath)
    ];
}
