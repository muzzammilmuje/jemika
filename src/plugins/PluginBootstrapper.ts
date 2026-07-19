import { invoke } from "@tauri-apps/api/core";

// Use Vite's glob import to get raw text of all files in the example plugin directory
const rawModules = import.meta.glob('./examples/example-plugin/*.*', { query: '?raw', import: 'default' });

export async function bootstrapExamplePlugin() {
    try {
        // Check if plugins are already initialized (e.g. if the directory exists AND has manifest)
        const manifestExists = await invoke("plugin_read_manifest", { pluginId: "example.plugin" }).catch(() => null);
        if (manifestExists) {
            return; // Already installed
        }

        const files: Record<string, string> = {};
        
        console.log(`Found ${Object.keys(rawModules).length} files to bootstrap`);
        for (const path in rawModules) {
            const content = (await rawModules[path]()) as string;
            // extract filename from path like './examples/example-plugin/manifest.json'
            const filename = path.split('/').pop();
            if (filename) {
                files[filename] = content;
                console.log(`Prepared file: ${filename}`);
            }
        }
        
        console.log("Sending files to Rust:", Object.keys(files));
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
