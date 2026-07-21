import { permissionManager, SupportedPermission } from "./PluginPermission";
import { commandRegistry } from "../commands/CommandRegistry";
import { pluginEventBus, EventCallback } from "./PluginEventBus";
import { pluginStorage } from "./PluginStorage";
import { sidebarRegistry, SidebarItem } from "./SidebarRegistry";
import { settingsRegistry, SettingsPage } from "./SettingsRegistry";
import { Disposable } from "./PluginTypes";
import { invoke } from "@tauri-apps/api/core";
import { pdfService } from "../pdf/PDFService";
import { aiManager } from "../ai/AIManager";
import { embeddingService } from '../ai/embeddings/EmbeddingService';
import { AIPluginAPI, AIPromptRequest, ResearchPluginAPI } from "./PluginTypes";
import { documentParser, documentCache } from "../research/ResearchService";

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

    public ai: AIPluginAPI = {
        chat: async (request: AIPromptRequest) => {
            this.checkPerm("ai.chat" as any); // Assuming ai.chat is added to permissions later
            return await aiManager.chat(request);
        },
        complete: async (prompt: string, model?: string) => {
            this.checkPerm("ai.chat" as any);
            const activeModel = model || aiManager.getActiveModelId() || '';
            return await aiManager.complete(prompt, { model: activeModel });
        },
        stream: async (request: AIPromptRequest) => {
            this.checkPerm("ai.chat" as any);
            const stream = await aiManager.stream(request);
            return {
                onToken: stream.onToken.bind(stream),
                cancel: stream.cancel.bind(stream),
                next: stream.next.bind(stream)
            };
        },
        listModels: async () => {
            return await aiManager.listModels();
        },
        getProvider: () => {
            return aiManager.getActiveProviderId();
        },
        getCapabilities: () => {
            return aiManager.getCapabilities();
        },
        countTokens: async (text: string) => {
            return await aiManager.countTokens(text);
        },
        estimateCost: async (request: AIPromptRequest) => {
            return await aiManager.estimateCost(request);
        },
        embeddings: {
            schedule: async (chunk: any, documentPath: string, parserVersion: string) => {
                await embeddingService.embedChunk(chunk, documentPath, parserVersion);
            },
            listProviders: () => {
                const provider = embeddingService.getActiveProvider();
                return provider ? [provider.id] : [];
            },
            getStatus: () => {
                const status = embeddingService.getStatus();
                return {
                    isProcessing: status.isProcessing,
                    pendingChunks: status.pendingChunks,
                    completedChunks: status.completedChunks,
                };
            },
        }
    };

    public research: ResearchPluginAPI = {
        parse: async (file: any) => {
            this.checkPerm("research.read" as any);
            return await documentParser.parse(file);
        },
        getDocument: async (id: string) => {
            this.checkPerm("research.read" as any);
            return await documentCache.getDocument(id);
        },
        getChunks: async (id: string) => {
            this.checkPerm("research.read" as any);
            return await documentCache.getChunks(id);
        },
        invalidateCache: async (id: string) => {
            this.checkPerm("research.write" as any);
            return await documentCache.invalidateDocument(id);
        },
        getStatistics: async (id: string) => {
            this.checkPerm("research.read" as any);
            const doc = await documentCache.getDocument(id);
            return doc ? doc.statistics : null;
        },
        getParserVersion: () => {
            return documentParser.parserVersion;
        }
    };
}

