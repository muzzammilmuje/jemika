import { commandRegistry } from "./CommandRegistry";
import { useAppStore } from "../core/store/appStore";
import { useSearchStore } from "../core/store/searchStore";
import { invoke } from "@tauri-apps/api/core";

export function registerDefaultCommands() {
    commandRegistry.register({
        id: "file.new",
        label: "Create new note",
        category: "File",
        execute: async () => {
            const state = useAppStore.getState();
            if (state.activeVault) {
                const config = state.globalConfig;
                let defaultLoc = config?.default_new_note_location === '/' ? '' : (config?.default_new_note_location || '');
                if (defaultLoc.startsWith('/')) defaultLoc = defaultLoc.slice(1);
                if (defaultLoc.startsWith('\\')) defaultLoc = defaultLoc.slice(1);
                const name = `Untitled Note ${Date.now()}.md`;
                await state.createNode(defaultLoc, name, false);
            }
        }
    });

    commandRegistry.register({
        id: "search.global",
        label: "Open global search",
        category: "Search",
        execute: () => {
            useSearchStore.getState().setSearchOpen(true);
        }
    });

    commandRegistry.register({
        id: "view.settings",
        label: "Open Settings",
        category: "View",
        execute: () => {
            useAppStore.getState().setSettingsOpen(true);
        }
    });

    commandRegistry.register({
        id: "file.delete",
        label: "Delete current note",
        category: "File",
        execute: async () => {
            const state = useAppStore.getState();
            if (state.activeFile) {
                await state.deleteNodes([state.activeFile.path], { [state.activeFile.path]: false });
            }
        }
    });

    commandRegistry.register({
        id: "file.duplicate",
        label: "Duplicate Note",
        category: "File",
        execute: async () => {
            const state = useAppStore.getState();
            if (state.activeFile) {
                try {
                    await invoke('vault.duplicate_note', { path: state.activeFile.path });
                    state.fetchFiles();
                } catch (e) {
                    alert("Failed to duplicate: " + e);
                }
            }
        }
    });

    commandRegistry.register({
        id: "file.move",
        label: "Move Note",
        category: "File",
        execute: async () => {
            const state = useAppStore.getState();
            if (state.activeFile) {
                const oldPath = state.activeFile.path;
                const newParent = prompt(`Move '${state.activeFile.filename}' to folder:\n(Leave empty for root, e.g., 'FolderA/FolderB')`, "");
                if (newParent !== null) {
                    const newPath = newParent.trim() === "" ? state.activeFile.filename : `${newParent.trim()}/${state.activeFile.filename}`;
                    if (newPath !== oldPath) {
                        try {
                            await invoke('vault.rename_path', { oldPath, newPath });
                            state.fetchFiles();
                        } catch (e) {
                            alert("Failed to move: " + e);
                        }
                    }
                }
            }
        }
    });

    commandRegistry.register({
        id: "template.insert",
        label: "Insert Template",
        category: "Template",
        execute: async () => {
            const state = useAppStore.getState();
            if (!state.activeFile) return alert("Open a file first to insert a template.");
            
            const { TemplateService } = await import("../templates/TemplateService");
            const { TemplateParser } = await import("../templates/TemplateParser");
            
            const templateFile = await TemplateService.promptForTemplate();
            if (templateFile) {
                const content = await TemplateService.getTemplateContent(templateFile.path);
                const parsed = TemplateParser.parse(content, { title: state.activeFile.filename.replace(/\.md$/, ''), filepath: state.activeFile.path });
                window.dispatchEvent(new CustomEvent('editor-insert-text', { detail: { text: parsed } }));
            }
        }
    });

    commandRegistry.register({
        id: "template.create_note",
        label: "Create Note From Template",
        category: "Template",
        execute: async () => {
            const state = useAppStore.getState();
            if (!state.activeVault) return;
            
            const { TemplateService } = await import("../templates/TemplateService");
            const { TemplateParser } = await import("../templates/TemplateParser");
            
            const templateFile = await TemplateService.promptForTemplate();
            if (templateFile) {
                const title = prompt("Enter new note title:") || "Untitled Note";
                const safeName = title.replace(/[<>:"/\\|?*]/g, '');
                const filename = safeName.endsWith('.md') ? safeName : `${safeName}.md`;
                
                const content = await TemplateService.getTemplateContent(templateFile.path);
                const parsed = TemplateParser.parse(content, { title: safeName, filepath: filename });
                
                const config = state.globalConfig;
                let defaultLoc = config?.default_new_note_location === '/' ? '' : (config?.default_new_note_location || '');
                if (defaultLoc.startsWith('/')) defaultLoc = defaultLoc.slice(1);
                if (defaultLoc.startsWith('\\')) defaultLoc = defaultLoc.slice(1);
                
                await state.createNode(defaultLoc, filename, false);
                // Need a tiny delay for the file to be created and active
                setTimeout(() => {
                    window.dispatchEvent(new CustomEvent('editor-insert-text', { detail: { text: parsed } }));
                }, 200);
            }
        }
    });

    commandRegistry.register({
        id: "vault.health_check",
        label: "Vault Health Check",
        category: "System",
        execute: async () => {
            try {
                const report = await invoke<{ total_files: number, broken_links: number, missing_index: number, orphan_records: number }>('vault.health_check');
                alert(`Vault Health\n\nFiles: ${report.total_files}\nBroken Links: ${report.broken_links}\nMissing Index: ${report.missing_index}\nOrphan Records: ${report.orphan_records}`);
            } catch (e) {
                alert("Health check failed: " + e);
            }
        }
    });
}
