import { invoke } from '@tauri-apps/api/core';

export class PluginStorage {
    public async get(pluginId: string, key: string): Promise<any> {
        try {
            const dataStr = await invoke<string>('plugin_read_storage', { pluginId });
            const data = JSON.parse(dataStr);
            return data[key];
        } catch (err) {
            console.error(`Error reading storage for plugin ${pluginId}:`, err);
            return null;
        }
    }

    public async set(pluginId: string, key: string, value: any): Promise<void> {
        try {
            const dataStr = await invoke<string>('plugin_read_storage', { pluginId }).catch(() => "{}");
            let data: Record<string, any> = {};
            try {
                data = JSON.parse(dataStr);
            } catch (e) {
                // Ignore parse errors if file is corrupted
            }
            data[key] = value;
            await invoke('plugin_write_storage', { pluginId, content: JSON.stringify(data, null, 2) });
        } catch (err) {
            console.error(`Error writing storage for plugin ${pluginId}:`, err);
        }
    }
    public async delete(pluginId: string, key: string): Promise<void> {
        try {
            const dataStr = await invoke<string>('plugin_read_storage', { pluginId }).catch(() => "{}");
            let data: Record<string, any> = {};
            try {
                data = JSON.parse(dataStr);
            } catch (e) {}
            
            if (key in data) {
                delete data[key];
                await invoke('plugin_write_storage', { pluginId, content: JSON.stringify(data, null, 2) });
            }
        } catch (err) {
            console.error(`Error deleting storage key for plugin ${pluginId}:`, err);
        }
    }
}

export const pluginStorage = new PluginStorage();
