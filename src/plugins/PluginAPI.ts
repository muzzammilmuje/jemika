import { permissionManager, SupportedPermission } from "./PluginPermission";
import { commandRegistry } from "../commands/CommandRegistry";
import { pluginEventBus, EventCallback } from "./PluginEventBus";
import { pluginStorage } from "./PluginStorage";
import { sidebarRegistry, SidebarItem } from "./SidebarRegistry";
import { settingsRegistry, SettingsPage } from "./SettingsRegistry";
import { Disposable } from "./PluginTypes";
import { invoke } from "@tauri-apps/api/core";
import { pdfService } from "../pdf/PDFService";

export type CommandCallback = () => void | Promise<void>;

export class PluginAPI {
    constructor(
        private pluginId: string, 
        private onDisposableCreated: (d: Disposable) => void
    ) {}

    private checkPerm(permission: SupportedPermission) {
        permissionManager.checkOrThrow(this.pluginId, permission);
    }

    public vault = {
        read: async (path: string): Promise<string> => {
            this.checkPerm("vault.read");
            return await invoke("vault.read_file", { path });
        },
        write: async (path: string, content: string): Promise<void> => {
            this.checkPerm("vault.write");
            await invoke("vault.write_file", { path, content });
        }
    };

    public commands = {
        register: (id: string, name: string, callback: CommandCallback): Disposable => {
            const fullId = `${this.pluginId}:${id}`;
            commandRegistry.register({
                id: fullId,
                label: name,
                category: this.pluginId,
                execute: callback
            });
            const d = { dispose: () => commandRegistry.unregister(fullId) };
            this.onDisposableCreated(d);
            return d;
        },
        execute: (id: string) => {
            const commands = commandRegistry.getCommands();
            const cmd = commands.find(c => c.id === id);
            if (cmd) cmd.execute();
        }
    };

    public sidebar = {
        registerPanel: (item: Omit<SidebarItem, 'pluginId'>): Disposable => {
            const d = sidebarRegistry.registerItem(this.pluginId, item);
            this.onDisposableCreated(d);
            return d;
        }
    };

    public settings = {
        register: (page: Omit<SettingsPage, 'pluginId'>): Disposable => {
            const d = settingsRegistry.registerPage(this.pluginId, page);
            this.onDisposableCreated(d);
            return d;
        }
    };

    public events = {
        subscribe: (event: string, callback: EventCallback): Disposable => {
            pluginEventBus.subscribe(this.pluginId, event, callback);
            const d = { dispose: () => pluginEventBus.unsubscribe(this.pluginId, event, callback) };
            this.onDisposableCreated(d);
            return d;
        },
        emit: (event: string, payload?: any) => {
            pluginEventBus.emit(event, payload);
        }
    };

    public storage = {
        get: async (key: string): Promise<any> => {
            return pluginStorage.get(this.pluginId, key);
        },
        set: async (key: string, value: any): Promise<void> => {
            return pluginStorage.set(this.pluginId, key, value);
        },
        delete: async (key: string): Promise<void> => {
            return pluginStorage.delete(this.pluginId, key);
        }
    };

    public notifications = {
        show: (message: string) => {
            // Very simple notification logic for now
            alert(`[${this.pluginId}] ${message}`);
        }
    };

    public pdf = {
        getMetadata: (fileId: string) => pdfService.getMetadata(fileId),
        getDocumentText: (fileId: string) => pdfService.getDocumentText(fileId),
        getPageText: (fileId: string, pageNumber: number) => pdfService.getPageText(fileId, pageNumber),
        getSelection: () => pdfService.getSelection()
    };
}
