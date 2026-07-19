import { PluginManifest } from "./PluginTypes";

export class PluginValidator {
    public static validateManifest(manifest: any): asserts manifest is PluginManifest {
        try {
            if (!manifest.id || typeof manifest.id !== 'string') {
                throw new Error("Missing or invalid string 'id'");
            }
            if (!manifest.name || typeof manifest.name !== 'string') {
                throw new Error("Missing or invalid string 'name'");
            }
            if (!manifest.version || typeof manifest.version !== 'string') {
                throw new Error("Missing or invalid string 'version'");
            }
            if (!manifest.main || typeof manifest.main !== 'string') {
                throw new Error("Missing main entry file");
            }
            if (!Array.isArray(manifest.permissions)) {
                throw new Error("'permissions' must be an array");
            }
        } catch (e: any) {
            throw new Error(`Plugin Validation Failed\nPlugin:\n${manifest?.id || 'Unknown'}\nReason:\n${e.message}`);
        }
    }
}
