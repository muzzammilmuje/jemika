import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { listen } from '@tauri-apps/api/event';

export interface RecentVault {
    id: string;
    name: string;
    path: string;
    last_opened: string;
}

export interface GlobalConfig {
    recent_vaults: RecentVault[];
    last_opened_vault_id: string | null;
    theme: string;
    window_width: number;
    window_height: number;
}

export interface VaultMetadata {
    vault_version: number;
    id: string;
    created_at: string;
    app_version: string;
}

export interface FileNode {
    name: string;
    type: string;
    children?: FileNode[];
}

interface VaultOpenResult {
    metadata: VaultMetadata;
    config: GlobalConfig;
}

interface AppState {
    isLoading: boolean;
    activeVault: VaultMetadata | null;
    globalConfig: GlobalConfig | null;
    error: string | null;
    
    files: FileNode[];
    indexProgress: number | null;
    lastSyncTime: number | null;
    
    // Actions
    loadInitialState: () => Promise<void>;
    createVault: () => Promise<void>;
    openVault: () => Promise<void>;
    openRecentVault: (path: string) => Promise<void>;
    closeVault: () => void;
    initListeners: () => Promise<void>;
    fetchFiles: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
    isLoading: true,
    activeVault: null,
    globalConfig: null,
    error: null,
    files: [],
    indexProgress: null,
    lastSyncTime: null,

    initListeners: async () => {
        await listen<{ count: number }>('vault:index-progress', (event) => {
            set({ indexProgress: event.payload.count });
        });

        await listen<{ count: number }>('vault:sync-complete', (event) => {
            console.log(`Vault sync complete. Updated ${event.payload.count} files.`);
            set({ lastSyncTime: Date.now(), indexProgress: null });
            get().fetchFiles();
        });

        await listen<{ files: string[] }>('vault:file-modified', (event) => {
            console.log(`Vault files modified:`, event.payload.files);
            get().fetchFiles();
        });
    },

    fetchFiles: async () => {
        if (!get().activeVault) return;
        try {
            const files = await invoke<FileNode[]>('vault.get_files');
            set({ files });
        } catch (e: any) {
            console.error("Failed to fetch files:", e);
        }
    },

    loadInitialState: async () => {
        try {
            set({ isLoading: true, error: null });
            
            await get().initListeners();
            
            const config = await invoke<GlobalConfig>('app.get_global_config');
            
            // Auto open last vault if it exists
            if (config.last_opened_vault_id && config.recent_vaults.length > 0) {
                const lastVault = config.recent_vaults.find(v => v.id === config.last_opened_vault_id);
                if (lastVault) {
                    try {
                        const result = await invoke<VaultOpenResult>('vault.open', { path: lastVault.path });
                        set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
                        get().fetchFiles();
                        return;
                    } catch (e: any) {
                        console.error("Failed to auto-open last vault:", e);
                        // Fall back to selector
                    }
                }
            }
            
            set({ globalConfig: config, isLoading: false });
        } catch (e: any) {
            set({ error: e.toString(), isLoading: false });
        }
    },

    createVault: async () => {
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: "Create New MujeOS Vault"
            });
            if (selected && typeof selected === 'string') {
                set({ isLoading: true });
                const result = await invoke<VaultOpenResult>('vault.create', { path: selected });
                set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
                get().fetchFiles();
            }
        } catch (e: any) {
            set({ error: e.toString(), isLoading: false });
        }
    },

    openVault: async () => {
        try {
            const selected = await open({
                directory: true,
                multiple: false,
                title: "Open MujeOS Vault"
            });
            if (selected && typeof selected === 'string') {
                set({ isLoading: true });
                const result = await invoke<VaultOpenResult>('vault.open', { path: selected });
                set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
                get().fetchFiles();
            }
        } catch (e: any) {
            set({ error: e.toString(), isLoading: false });
        }
    },
    
    openRecentVault: async (path: string) => {
        try {
            set({ isLoading: true });
            const result = await invoke<VaultOpenResult>('vault.open', { path });
            set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
            get().fetchFiles();
        } catch (e: any) {
            set({ error: e.toString(), isLoading: false });
        }
    },

    closeVault: () => {
        set({ activeVault: null, files: [], indexProgress: null });
    }
}));
