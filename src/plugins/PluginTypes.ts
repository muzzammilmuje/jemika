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

export interface AIPromptRequest {
    model?: string;
    messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
    temperature?: number;
    maxTokens?: number;
}

export interface AIStreamChunk {
    text: string;
    isDone: boolean;
}

export interface AIPluginAPI {
    chat(request: AIPromptRequest): Promise<{ content: string }>;
    complete(prompt: string, model?: string): Promise<string>;
    stream(request: AIPromptRequest): Promise<{ 
        onToken: (cb: (chunk: AIStreamChunk) => void) => void,
        cancel: () => void,
        next: () => Promise<AIStreamChunk>
    }>;
    listModels(): Promise<{ id: string, name: string }[]>;
    getProvider(): string | null;
    getCapabilities(): string[];
    countTokens(text: string): Promise<number>;
    estimateCost(request: AIPromptRequest): Promise<number>;
    embeddings: EmbeddingsPluginAPI;
}

export interface EmbeddingsPluginAPI {
    schedule(chunk: any, documentPath: string, parserVersion: string): Promise<void>;
    listProviders(): string[];
    getStatus(): { isProcessing: boolean; pendingChunks: number; completedChunks: number };
}

export interface ResearchPluginAPI {
    parse(file: any): Promise<any>;
    getDocument(id: string): Promise<any | null>;
    getChunks(id: string): Promise<any[]>;
    invalidateCache(id: string): Promise<void>;
    getStatistics(id: string): Promise<any | null>;
    getParserVersion(): string;
}

