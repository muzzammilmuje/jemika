import { invoke } from "@tauri-apps/api/core";
import { FileMetadata } from "../core/store/appStore";

export class TemplateService {
    static async getTemplates(): Promise<FileMetadata[]> {
        try {
            // Assuming _templates is indexed like regular files
            const files = await invoke<FileMetadata[]>('vault.search', {
                query: {
                    text: null,
                    filters: { folders: ["_templates"] },
                    pagination: { limit: 100, offset: 0 }
                }
            });
            return files.filter(f => !f.is_directory);
        } catch (e) {
            console.error("Failed to get templates", e);
            return [];
        }
    }

    static async getTemplateContent(path: string): Promise<string> {
        try {
            const bytes = await invoke<number[]>('vault.get_file', { path });
            return new TextDecoder().decode(new Uint8Array(bytes));
        } catch (e) {
            console.error("Failed to get template content", e);
            return "";
        }
    }

    static async promptForTemplate(): Promise<FileMetadata | null> {
        const templates = await this.getTemplates();
        if (templates.length === 0) {
            alert("No templates found in _templates folder.");
            return null;
        }
        
        // Simple prompt for now - could be a nice UI modal in the future
        const names = templates.map((t, i) => `${i + 1}. ${t.filename}`).join('\n');
        const selection = prompt(`Select a template (enter number):\n${names}`);
        const idx = parseInt(selection || "") - 1;
        
        if (idx >= 0 && idx < templates.length) {
            return templates[idx];
        }
        return null;
    }
}
