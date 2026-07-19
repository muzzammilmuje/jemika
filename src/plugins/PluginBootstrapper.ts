import { invoke } from "@tauri-apps/api/core";

// Use Vite's glob import to get raw text of all files in the example plugin directory
const rawModules = import.meta.glob('./examples/example-plugin/*.*', { query: '?raw', import: 'default' });

export async function bootstrapExamplePlugin() {
    try {
        // Check if plugins are already initialized (e.g. if the directory exists)
        // A simple way is to check if the example plugin is in the list
        const pluginIds: string[] = await invoke("plugin_list");
        if (pluginIds.includes("example.plugin")) {
            return; // Already installed
        }

        const files: Record<string, string> = {};
        
        for (const path in rawModules) {
            const content = (await rawModules[path]()) as string;
            // extract filename from path like './examples/example-plugin/manifest.json'
            const filename = path.split('/').pop();
            if (filename) {
                files[filename] = content;
            }
        }
        
        // Push raw files to the rust backend
        await invoke("plugin_install_raw", { 
            pluginId: "example.plugin", 
            files 
        });
        
        console.log("Example plugin bootstrapped successfully");
    } catch (e) {
        console.error("Failed to bootstrap example plugin", e);
    }
}
