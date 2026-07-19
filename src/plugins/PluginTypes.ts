import { PluginAPI } from "./PluginAPI";

export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    main: string;
    permissions: string[];
    minZeeVaultVersion?: string;
}

export interface ZeePlugin {
    onLoad(api: PluginAPI): void | Promise<void>;
    onEnable(): void | Promise<void>;
    onDisable(): void | Promise<void>;
    onUnload(): void | Promise<void>;
}

export type PluginState = "installed" | "loaded" | "enabled" | "disabled" | "error" | "unloaded";

export interface RuntimePlugin {
    id: string;
    manifest: PluginManifest;
    state: PluginState;
    instance?: ZeePlugin;
    error?: string;
}
