import { pluginLoader } from "./PluginLoader";
import { pluginRegistry } from "./PluginRegistry";
import { usePluginStore } from "./PluginStore";
import { RuntimePlugin, PluginState } from "./PluginTypes";
import { permissionManager } from "./PluginPermission";
import { PluginAPI } from "./PluginAPI";
import { commandRegistry } from "./CommandRegistry";
import { pluginEventBus } from "./PluginEventBus";
import { invoke } from "@tauri-apps/api/core";

export class PluginManager {
    public async loadPlugins() {
        try {
            // Ask backend for a list of all installed plugins
            const pluginIds: string[] = await invoke("plugin_list");
            
            // Ask backend for a list of enabled plugins
            const enabledIds: string[] = await invoke("plugin_get_enabled");
            const enabledSet = new Set(enabledIds);

            for (const id of pluginIds) {
                await this.installPlugin(id, false); // Just register it
                if (enabledSet.has(id)) {
                    await this.enablePlugin(id);
                }
            }
        } catch (e) {
            console.error("Failed to load plugins on startup", e);
        }
    }

    public async installPlugin(pluginId: string, shouldEnable: boolean = false) {
        try {
            // 1. Read manifest
            const manifest = await pluginLoader.readManifest(pluginId);
            
            // 2. Register permissions
            permissionManager.registerPlugin(pluginId, manifest.permissions || []);
            
            // 3. Create runtime entry
            const runtimePlugin: RuntimePlugin = {
                id: pluginId,
                manifest,
                state: "installed"
            };

            // 4. Add to registry
            pluginRegistry.register(runtimePlugin);
            this.syncStore();

            if (shouldEnable) {
                await this.enablePlugin(pluginId);
            }
        } catch (e: any) {
            console.error(`Failed to install plugin ${pluginId}`, e);
            // Do not register incomplete or broken plugins on install
        }
    }

    public async enablePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) throw new Error(`Plugin ${pluginId} not found`);
        if (plugin.state === "enabled") return; // already enabled

        try {
            // 1. Load JS bundle
            const instance = await pluginLoader.loadPluginEntry(pluginId, plugin.manifest.main);
            plugin.instance = instance;
            
            // 2. Call onLoad
            const api = new PluginAPI(pluginId);
            await instance.onLoad(api);
            
            // 3. Call onEnable
            await instance.onEnable();
            
            // 4. Update state
            plugin.state = "enabled";
            this.syncStore();
            
            // 5. Persist enabled state to backend
            await invoke("plugin_enable", { pluginId });
            
        } catch (e: any) {
            console.error(`Failed to enable plugin ${pluginId}`, e);
            plugin.state = "error";
            const msg = e.message || String(e);
            if (msg.includes("Stage:\n")) {
                 plugin.error = `Plugin Load Failed\n\nPlugin:\n${pluginId}\n\n${msg}`;
            } else {
                 plugin.error = `Plugin Load Failed\n\nPlugin:\n${pluginId}\n\nStage:\nLoading entry file\n\nReason:\n${msg}`;
            }
            this.syncStore();
        }
    }

    public async disablePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) throw new Error(`Plugin ${pluginId} not found`);
        if (plugin.state !== "enabled") return;

        try {
            // 1. Call onDisable
            if (plugin.instance) {
                await plugin.instance.onDisable();
            }
            
            // 2. Clean up registrations
            commandRegistry.removeByPlugin(pluginId);
            pluginEventBus.removeByPlugin(pluginId);

            // 3. Update state
            plugin.state = "disabled";
            this.syncStore();
            
            // 4. Persist to backend
            await invoke("plugin_disable", { pluginId });

        } catch (e: any) {
            console.error(`Failed to disable plugin ${pluginId}`, e);
            plugin.state = "error";
            plugin.error = e.message;
            this.syncStore();
        }
    }

    public async removePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) return;

        if (plugin.state === "enabled") {
            await this.disablePlugin(pluginId);
        }

        try {
            if (plugin.instance) {
                await plugin.instance.onUnload();
            }
        } catch (e) {
            console.error(`Error unloading plugin ${pluginId}`, e);
        }

        permissionManager.unregisterPlugin(pluginId);
        pluginRegistry.unregister(pluginId);
        this.syncStore();
        
        // Instruct backend to remove plugin files
        await invoke("plugin_remove", { pluginId });
    }

    private syncStore() {
        usePluginStore.getState().setPlugins(pluginRegistry.getAll());
    }
}

export const pluginManager = new PluginManager();
