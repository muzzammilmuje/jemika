import { PluginManifest, ZeePlugin } from "./PluginTypes";
import { invoke } from "@tauri-apps/api/core";

import { PluginValidator } from "./PluginValidator";

export class PluginLoader {
    /**
     * Reads manifest from a plugin folder path
     */
    public async readManifest(pluginId: string): Promise<PluginManifest> {
        // We will call our rust backend to read the manifest securely
        try {
            const manifestStr = await invoke<string>("plugin_read_manifest", { pluginId });
            const manifest = JSON.parse(manifestStr);
            PluginValidator.validateManifest(manifest);
            return manifest;
        } catch (e: any) {
            // Re-throw validation errors as is, others wrap nicely
            if (e.message && e.message.startsWith("Plugin Validation Failed")) {
                throw e;
            }
            throw new Error(`Failed to load manifest for plugin ${pluginId}:\nManifest path: .mujeos/plugins/${pluginId}/manifest.json\nError: ${e}`);
        }
    }

    public async loadPluginEntry(pluginId: string, mainFile: string): Promise<ZeePlugin> {
        try {
            // Read raw source code via Tauri
            const sourceCode = await invoke<string>("plugin_read_entry", { pluginId, mainFile });
            
            // Create a Blob containing the module source
            const blob = new Blob([sourceCode], { type: 'text/javascript' });
            const url = URL.createObjectURL(blob);
            
            let module;
            try {
                // Dynamically import from the local blob URL
                module = await import(/* @vite-ignore */ url);
            } finally {
                // Always clean up the object URL to avoid memory leaks
                URL.revokeObjectURL(url);
            }
            
            if (!module.default) {
                throw new Error(`Plugin ${pluginId} must export a default object.`);
            }

            const PluginClass = module.default;
            return (typeof PluginClass === 'function' ? new PluginClass() : PluginClass) as ZeePlugin;
            
        } catch (e: any) {
            // Include stage in error so PluginManager logs it correctly
            throw new Error(`Stage:\nLoading entry file\n\nReason:\n${e.message || e}`);
        }
    }

}

export const pluginLoader = new PluginLoader();
