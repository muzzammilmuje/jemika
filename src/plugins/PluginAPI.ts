import { permissionManager, SupportedPermission } from "./PluginPermission";
import { commandRegistry, CommandCallback } from "./CommandRegistry";
import { pluginEventBus, EventCallback } from "./PluginEventBus";
import { pluginStorage } from "./PluginStorage";
// Using dummy core imports for now since we're creating the API layer
// In a real implementation these would map to actual ZeeVault services
// import { VaultService } from "../services/VaultService";

export class PluginAPI {
    constructor(private pluginId: string) {}

    private checkPerm(permission: SupportedPermission) {
        permissionManager.checkOrThrow(this.pluginId, permission);
    }

    public vault = {
        readFile: async (path: string): Promise<string> => {
            this.checkPerm("vault.read");
            // delegate to core Vault API
            console.log(`Plugin ${this.pluginId} reading file ${path}`);
            return "";
        },
        createFile: async (path: string, content: string): Promise<void> => {
            this.checkPerm("vault.write");
            console.log(`Plugin ${this.pluginId} creating file ${path}`);
        }
    };

    public workspace = {
        openPane: (viewType: string, options?: any) => {
            this.checkPerm("ui.modify");
            console.log(`Plugin ${this.pluginId} opening pane ${viewType}`);
        }
    };

    public ui = {
        // UI specific API can go here
    };

    public commands = {
        register: (id: string, name: string, callback: CommandCallback) => {
            // Note: Does command registration need a permission? We assume ui.modify or basic is enough
            commandRegistry.register(this.pluginId, id, name, callback);
        },
        execute: (id: string) => {
            commandRegistry.execute(id);
        }
    };

    public events = {
        subscribe: (event: string, callback: EventCallback) => {
            pluginEventBus.subscribe(this.pluginId, event, callback);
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
        }
    };
}
