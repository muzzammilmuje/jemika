import { PluginManifest, ZeePlugin } from "./PluginTypes";
import { invoke } from "@tauri-apps/api/core";

export class PluginLoader {
    /**
     * Reads manifest from a plugin folder path
     */
    public async readManifest(pluginId: string): Promise<PluginManifest> {
        // We will call our rust backend to read the manifest securely
        try {
            const manifestStr = await invoke<string>("plugin_read_manifest", { pluginId });
            const manifest: PluginManifest = JSON.parse(manifestStr);
            this.validateManifest(manifest);
            return manifest;
        } catch (e) {
            throw new Error(`Failed to load manifest for plugin ${pluginId}: ${e}`);
        }
    }

    /**
     * Loads the plugin main entry file.
     * Uses dynamic import from a custom tauri protocol URL or absolute path, 
     * assuming Tauri is configured to allow asset:// or we use standard http://localhost
     */
    public async loadPluginEntry(pluginId: string, mainFile: string): Promise<ZeePlugin> {
        try {
            // Ask rust for the full path or URL to the plugin main file
            const pluginUrl = await invoke<string>("plugin_get_entry_url", { pluginId, mainFile });
            
            // Note: In Vite/Tauri, loading arbitrary files outside the bundle requires the URL 
            // to be fetchable by the webview. We'll assume the URL returned is valid (e.g., asset:// protocol)
            const module = await import(/* @vite-ignore */ pluginUrl);
            
            if (!module.default) {
                throw new Error(`Plugin ${pluginId} must export a default class or object.`);
            }

            const PluginClass = module.default;
            return new PluginClass() as ZeePlugin;
            
        } catch (e) {
            throw new Error(`Failed to load plugin entry for ${pluginId}: ${e}`);
        }
    }

    private validateManifest(manifest: PluginManifest) {
        if (!manifest.id || typeof manifest.id !== 'string') throw new Error("Invalid manifest: missing string 'id'");
        if (!manifest.name || typeof manifest.name !== 'string') throw new Error("Invalid manifest: missing string 'name'");
        if (!manifest.version || typeof manifest.version !== 'string') throw new Error("Invalid manifest: missing string 'version'");
        if (!manifest.main || typeof manifest.main !== 'string') throw new Error("Invalid manifest: missing string 'main'");
        if (!Array.isArray(manifest.permissions)) throw new Error("Invalid manifest: 'permissions' must be an array");
    }
}

export const pluginLoader = new PluginLoader();
