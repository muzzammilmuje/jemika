import { RuntimePlugin } from "./PluginTypes";

export class PluginRegistry {
    private plugins: Map<string, RuntimePlugin> = new Map();

    public register(plugin: RuntimePlugin) {
        this.plugins.set(plugin.id, plugin);
    }

    public get(pluginId: string): RuntimePlugin | undefined {
        return this.plugins.get(pluginId);
    }

    public getAll(): RuntimePlugin[] {
        return Array.from(this.plugins.values());
    }

    public unregister(pluginId: string) {
        this.plugins.delete(pluginId);
    }
}

export const pluginRegistry = new PluginRegistry();
