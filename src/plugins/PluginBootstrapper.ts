import { invoke } from "@tauri-apps/api/core";

// Dynamically load all example plugins' files as raw text
const rawModules = import.meta.glob('./examples/**/*.*', { query: '?raw', import: 'default' });

export async function getAvailableExamples(): Promise<string[]> {
    const pluginIds = new Set<string>();
    for (const path in rawModules) {
        // path looks like './examples/hello-world/plugin.json'
        const parts = path.split('/');
        if (parts.length >= 3) {
            pluginIds.add(parts[2]); // The folder name is the ID
        }
    }
    return Array.from(pluginIds);
}

export async function installExamplePlugin(exampleId: string): Promise<void> {
    const prefix = `./examples/${exampleId}/`;
    const files: Record<string, string> = {};
    
    for (const path in rawModules) {
        if (path.startsWith(prefix)) {
            const content = (await rawModules[path]()) as string;
            const filename = path.substring(prefix.length);
            files[filename] = content;
        }
    }
    
    if (Object.keys(files).length === 0) {
        throw new Error(`Example plugin ${exampleId} not found`);
    }
    
    await invoke("plugin_install_raw", { 
        pluginId: exampleId, 
        files 
    });
}
