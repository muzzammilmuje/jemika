import { PluginAPI } from "./PluginAPI";

export interface Disposable {
    dispose(): void;
}

export interface PluginLogger {
    info(message: string, ...args: any[]): void;
    warn(message: string, ...args: any[]): void;
    error(message: string, ...args: any[]): void;
}

export interface PluginContext {
    api: PluginAPI;
    manifest: PluginManifest;
    pluginPath: string;
    storagePath: string;
    logger: PluginLogger;
}

export interface PluginManifest {
    id: string;
    name: string;
    version: string;
    description: string;
    author: string;
    main: string;
    permissions: string[];
    minAppVersion?: string;
    maxAppVersion?: string;
    homepage?: string;
    repository?: string;
    license?: string;
    icon?: string;
    keywords?: string[];
}

export interface ZeePlugin {
    onLoad(context: PluginContext): void | Promise<void>;
    onEnable(context: PluginContext): void | Promise<void>;
    onDisable(): void | Promise<void>;
    onUnload(): void | Promise<void>;
}

export type PluginState = "installed" | "loaded" | "enabled" | "disabled" | "error" | "unloaded" | "broken";

export interface PluginLog {
    timestamp: number;
    message: string;
}

export interface RuntimePlugin {
    id: string;
    manifest: PluginManifest;
    state: PluginState;
    instance?: ZeePlugin;
    error?: string;
    logs?: PluginLog[];
    context?: PluginContext;
    disposables?: Disposable[];
}
