import { pluginLoader } from "./PluginLoader";
import { pluginRegistry } from "./PluginRegistry";
import { usePluginStore } from "./PluginStore";
import { RuntimePlugin, PluginContext, Disposable } from "./PluginTypes";
import { permissionManager } from "./PluginPermission";
import { PluginAPI } from "./PluginAPI";
import { pluginEventBus } from "./PluginEventBus";
import { PluginLogger } from "./PluginLogger";
import { invoke } from "@tauri-apps/api/core";
import { useAppStore } from "../core/store/appStore";

const APP_VERSION = "0.17.0"; // Current MujeOS/ZeeVault version

function isVersionCompatible(minVersion: string | undefined, maxVersion: string | undefined, currentVersion: string): boolean {
    // Very simple version check for demonstration. A real app would use semver library.
    if (minVersion && minVersion > currentVersion) return false;
    if (maxVersion && maxVersion !== "0.x" && maxVersion < currentVersion) return false;
    return true;
}

export class PluginManager {
    public async loadPlugins() {
        try {
            const pluginIds: string[] = await invoke("plugin_list");
            const enabledIds: string[] = await invoke("plugin_get_enabled");
            const enabledSet = new Set(enabledIds);

            for (const id of pluginIds) {
                await this.installPlugin(id, false);
                if (enabledSet.has(id)) {
                    await this.enablePlugin(id);
                }
            }
        } catch (e) {
            console.error("Failed to load plugins on startup", e);
        }
    }

    public logPluginEvent(pluginId: string, message: string) {
        const config = useAppStore.getState().globalConfig;
        if (!config?.developer_mode) return;

        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) return;

        if (!plugin.logs) plugin.logs = [];

        plugin.logs.push({ timestamp: Date.now(), message });
        if (plugin.logs.length > 100) {
            plugin.logs = plugin.logs.slice(-100);
        }
        this.syncStore();
    }

    public async installPlugin(pluginId: string, shouldEnable: boolean = false) {
        try {
            const manifest = await pluginLoader.readManifest(pluginId);
            
            // Check compatibility
            if (!isVersionCompatible(manifest.minAppVersion, manifest.maxAppVersion, APP_VERSION)) {
                throw new Error(`Plugin requires ZeeVault version between ${manifest.minAppVersion || '*'} and ${manifest.maxAppVersion || '*'}, but current is ${APP_VERSION}`);
            }

            permissionManager.registerPlugin(pluginId, manifest.permissions || []);
            
            const runtimePlugin: RuntimePlugin = {
                id: pluginId,
                manifest,
                state: "installed",
                disposables: []
            };

            pluginRegistry.register(runtimePlugin);
            this.syncStore();
            this.logPluginEvent(pluginId, "Plugin installed successfully");

            if (shouldEnable) {
                await this.enablePlugin(pluginId);
            }
        } catch (e: any) {
            console.error(`Failed to install plugin ${pluginId}`, e);
            // We can register it as broken if we want, but for now just skip if manifest is completely unreadable
            const msg = e.message || String(e);
            if (msg.includes("requires ZeeVault version")) {
                const brokenPlugin: RuntimePlugin = {
                    id: pluginId,
                    manifest: { id: pluginId, name: pluginId, version: "unknown", description: "", author: "", main: "", permissions: [] },
                    state: "broken",
                    error: msg
                };
                pluginRegistry.register(brokenPlugin);
                this.syncStore();
            }
        }
    }

    private createPluginContext(plugin: RuntimePlugin): PluginContext {
        if (!plugin.disposables) plugin.disposables = [];
        
        const api = new PluginAPI(plugin.id, (d: Disposable) => {
            plugin.disposables!.push(d);
        });

        const logger = new PluginLogger(plugin.manifest.name);
        
        return {
            api,
            manifest: plugin.manifest,
            pluginPath: `.mujeos/plugins/${plugin.id}`, // relative path logic, depends on actual rust backend 
            storagePath: `.mujeos/plugins/${plugin.id}/data.json`,
            logger
        };
    }

    public async enablePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) throw new Error(`Plugin ${pluginId} not found`);
        if (plugin.state === "enabled") return; 

        try {
            this.logPluginEvent(pluginId, "Loading plugin entry file");
            const instance = await pluginLoader.loadPluginEntry(pluginId, plugin.manifest.main);
            plugin.instance = instance;
            
            plugin.context = this.createPluginContext(plugin);

            this.logPluginEvent(pluginId, "Calling onLoad()");
            if (instance.onLoad) {
                await instance.onLoad(plugin.context);
            }
            
            this.logPluginEvent(pluginId, "Calling onEnable()");
            if (instance.onEnable) {
                await instance.onEnable(plugin.context);
            }
            
            plugin.state = "enabled";
            this.logPluginEvent(pluginId, "Plugin enabled");
            this.syncStore();
            
            // Emit namespaced event
            pluginEventBus.emit("plugin:enabled", { pluginId });
            
            await invoke("plugin_enable", { pluginId });
            
        } catch (e: any) {
            console.error(`Failed to enable plugin ${pluginId}`, e);
            plugin.state = "error";
            plugin.error = e.message || String(e);
            this.logPluginEvent(pluginId, `Error enabling plugin: ${plugin.error}`);
            this.syncStore();
        }
    }

    public async disablePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) throw new Error(`Plugin ${pluginId} not found`);
        if (plugin.state !== "enabled") return;

        try {
            if (plugin.instance && plugin.instance.onDisable) {
                this.logPluginEvent(pluginId, "Calling onDisable()");
                await plugin.instance.onDisable();
            }
        } catch (e: any) {
            console.error(`Error in onDisable for plugin ${pluginId}`, e);
            this.logPluginEvent(pluginId, `Error disabling plugin: ${e.message}`);
        } finally {
            // Guarantee state change even if onDisable throws
            plugin.state = "disabled";
            this.logPluginEvent(pluginId, "Plugin disabled");
            this.syncStore();
            
            pluginEventBus.emit("plugin:disabled", { pluginId });
            await invoke("plugin_disable", { pluginId });
        }
    }

    public async removePlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) return;

        if (plugin.state === "enabled") {
            await this.disablePlugin(pluginId);
        }

        try {
            if (plugin.instance && plugin.instance.onUnload) {
                this.logPluginEvent(pluginId, "Calling onUnload()");
                await plugin.instance.onUnload();
            }
        } catch (e: any) {
            console.error(`Error unloading plugin ${pluginId}`, e);
            this.logPluginEvent(pluginId, `Error unloading plugin: ${e}`);
        } finally {
            // Clean up disposables
            if (plugin.disposables) {
                this.logPluginEvent(pluginId, `Disposing ${plugin.disposables.length} tracked resources`);
                for (const d of plugin.disposables) {
                    try { d.dispose(); } catch (e) { console.error(`Error disposing resource for ${pluginId}`, e); }
                }
                plugin.disposables = [];
            }
            
            pluginEventBus.removeByPlugin(pluginId);

            this.logPluginEvent(pluginId, "Unregistering plugin");
            permissionManager.unregisterPlugin(pluginId);
            pluginRegistry.unregister(pluginId);
            this.syncStore();
            
            await invoke("plugin_remove", { pluginId });
        }
    }

    public async reloadPlugin(pluginId: string) {
        const plugin = pluginRegistry.get(pluginId);
        if (!plugin) return;

        this.logPluginEvent(pluginId, "--- Reloading Plugin ---");
        
        if (plugin.state === "enabled") {
            await this.disablePlugin(pluginId);
        }

        // Try unloading
        try {
            if (plugin.instance && plugin.instance.onUnload) {
                this.logPluginEvent(pluginId, "Calling onUnload()");
                await plugin.instance.onUnload();
            }
        } catch(e) {}
        
        // Clean up disposables
        if (plugin.disposables) {
            for (const d of plugin.disposables) {
                try { d.dispose(); } catch(e) {}
            }
            plugin.disposables = [];
        }

        plugin.instance = undefined;
        plugin.context = undefined;
        
        await this.enablePlugin(pluginId);
    }

    private syncStore() {
        usePluginStore.getState().setPlugins(pluginRegistry.getAll());
    }
}

export const pluginManager = new PluginManager();
