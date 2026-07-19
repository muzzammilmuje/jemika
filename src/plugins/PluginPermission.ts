import { PluginManifest } from "./PluginTypes";

export type SupportedPermission = 
    | "vault.read"
    | "vault.write"
    | "database.read"
    | "database.write"
    | "ui.modify"
    | "network.access";

export class PermissionManager {
    private pluginPermissions: Map<string, Set<string>> = new Map();

    public registerPlugin(pluginId: string, permissions: string[]) {
        this.pluginPermissions.set(pluginId, new Set(permissions));
    }

    public unregisterPlugin(pluginId: string) {
        this.pluginPermissions.delete(pluginId);
    }

    public check(pluginId: string, permission: SupportedPermission): boolean {
        const permissions = this.pluginPermissions.get(pluginId);
        if (!permissions) {
            // Unknown plugins have zero permissions
            return false;
        }
        return permissions.has(permission);
    }
    
    public checkOrThrow(pluginId: string, permission: SupportedPermission): void {
        if (!this.check(pluginId, permission)) {
            throw new Error(`Permission denied: Plugin '${pluginId}' does not have the '${permission}' permission.`);
        }
    }
}

export const permissionManager = new PermissionManager();
