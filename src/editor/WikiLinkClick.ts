import { EditorView } from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';
import { WikiLinkProvider } from './WikiLinkProvider';

export function wikiLinkClick(provider: WikiLinkProvider, activeFilePath: string) {
    return EditorView.domEventHandlers({
        mousedown(event, view) {
            // Check if Alt or Ctrl is held down for clicking links
            if (!event.altKey && !event.metaKey && !event.ctrlKey) return false;

            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos === null) return false;

            let targetPath: string | null = null;

            // Iterate over marks at this position to find our decoration
            const target = event.target as HTMLElement;
            if (target.classList.contains('cm-wikilink')) {
                targetPath = target.getAttribute('data-target');
            }

            if (targetPath) {
                event.preventDefault();
                // Handle navigation
                provider.exists(targetPath).then(exists => {
                    if (exists) {
                        invoke('vault_open', { path: targetPath });
                    } else {
                        // Create unresolved link in same directory
                        invoke('vault.create_file_from_link', { 
                            name: targetPath,
                            parentPath: activeFilePath 
                        }).then((newMeta: any) => {
                            invoke('vault_open', { path: newMeta.path });
                        }).catch(console.error);
                    }
                });
                return true;
            }
            return false;
        }
    });
}
