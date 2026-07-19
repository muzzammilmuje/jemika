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
    default_new_note_location?: string;
    auto_save_interval?: number;
    developer_mode?: boolean;
}

export interface VaultMetadata {
    vault_version: number;
    id: string;
    created_at: string;
    app_version: string;
}

export interface FileMetadata {
    id: string;
    path: string;
    filename: string;
    extension: string | null;
    file_size: number;
    created_at: string | null;
    modified_at: string | null;
    mime_type: string | null;
    is_hidden: boolean;
    is_readonly: boolean;
    is_directory: boolean;
    tags?: string | null;
    custom_metadata?: string | null;
    snippet?: string;
}

export interface FileNode {
    name: string;
    path: string;
    type: string;
    children?: FileNode[];
}

export interface FileLinkInfo {
    path: string;
    filename: string;
    link_type: string | null;
    is_broken: boolean;
}

export interface FileLinksResponse {
    incoming: FileLinkInfo[];
    outgoing: FileLinkInfo[];
}

export interface GraphNode {
    id: string;
    title: string;
    tags: string | null;
    metadata: string | null;
}

export interface GraphEdge {
    source: string;
    target: string;
    link_type: string | null;
}

export interface GraphDataResponse {
    nodes: GraphNode[];
    edges: GraphEdge[];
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
    listenersInitialized: boolean;

    activeFile: FileMetadata | null;
    openFiles: FileMetadata[];
    selectedNodePaths: Set<string>;
    lastSelectedNodePath: string | null;
    isSettingsOpen: boolean;
    
    fileLinks: FileLinksResponse | null;
    graphData: GraphDataResponse | null;
    
    // Actions
    loadInitialState: () => Promise<void>;
    createVault: () => Promise<void>;
    openVault: () => Promise<void>;
    openRecentVault: (path: string) => Promise<void>;
    closeVault: () => Promise<void>;
    initListeners: () => Promise<void>;
    fetchFiles: () => Promise<void>;
    
    setActiveFile: (file: FileMetadata) => void;
    selectNode: (path: string, multi?: boolean) => void;
    toggleNodeSelection: (path: string) => void;
    selectRange: (path: string, visibleNodes: string[]) => void;
    clearSelection: () => void;
    closeFile: (id: string) => void;
    fetchFileLinks: (path: string) => Promise<void>;
    fetchGraphData: () => Promise<void>;
    
    setSettingsOpen: (open: boolean) => void;
    updateGlobalConfig: (config: GlobalConfig) => Promise<void>;
    renameRecentVault: (id: string, newName: string) => Promise<void>;
    removeRecentVault: (id: string) => Promise<void>;

    // Document Management
    expandedFolders: Set<string>;
    dirtyFiles: Record<string, string>; // Maps file.id to dirty content
    toggleFolder: (path: string) => void;
    updateFileContent: (id: string, content: string) => void;
    saveFile: (id: string, path: string, content: string) => Promise<void>;
    createNode: (parentPath: string, name: string, isDir: boolean) => Promise<void>;
    renameNode: (oldPath: string, newPath: string) => Promise<void>;
    deleteNodes: (paths: string[], isDirMap: Record<string, boolean>) => Promise<void>;
    
    // Metadata
    updateFileTags: (id: string, path: string, tags: string[]) => Promise<void>;
    updateFileCustomMetadata: (id: string, path: string, metadata: Record<string, any>) => Promise<void>;
    
    // Workspace State
    cursorCache: Record<string, number>;
    scrollCache: Record<string, number>;
    updateCursorState: (fileId: string, position: number) => void;
    updateScrollState: (fileId: string, position: number) => void;
    saveWorkspaceState: () => Promise<void>;
    loadWorkspaceState: (vaultId: string) => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
    isLoading: true,
    activeVault: null,
    globalConfig: null,
    error: null,
    files: [],
    indexProgress: null,
    lastSyncTime: null,
    listenersInitialized: false,
    activeFile: null,
    openFiles: [],
    selectedNodePaths: new Set(),
    lastSelectedNodePath: null,
    isSettingsOpen: false,

    fileLinks: null,
    graphData: null,
    cursorCache: {},
    scrollCache: {},

    updateCursorState: (fileId: string, position: number) => {
        set(state => ({
            cursorCache: { ...state.cursorCache, [fileId]: position }
        }));
    },
    
    updateScrollState: (fileId: string, position: number) => {
        set(state => ({
            scrollCache: { ...state.scrollCache, [fileId]: position }
        }));
    },

    saveWorkspaceState: async () => {
        const state = get();
        if (!state.activeVault) return;
        try {
            await invoke('vault.save_workspace_state', {
                vaultId: state.activeVault.id,
                activeFile: state.activeFile ? state.activeFile.id : null,
                openFilesJson: JSON.stringify(state.openFiles),
                cursorStateJson: JSON.stringify(state.cursorCache),
                scrollStateJson: JSON.stringify(state.scrollCache)
            });
        } catch (e) {
            console.error("Failed to save workspace state", e);
        }
    },

    loadWorkspaceState: async (vaultId: string) => {
        try {
            const state = await invoke<{ active_file: string | null, open_files_json: string, cursor_state_json: string, scroll_state_json: string }>('vault.load_workspace_state', { vaultId });
            const openFiles = JSON.parse(state.open_files_json);
            const cursorCache = JSON.parse(state.cursor_state_json);
            const scrollCache = JSON.parse(state.scroll_state_json);
            const activeFile = openFiles.find((f: FileMetadata) => f.id === state.active_file) || (openFiles.length > 0 ? openFiles[0] : null);
            
            set({ openFiles, cursorCache, scrollCache, activeFile });
        } catch (e) {
            console.log("No previous workspace state found or failed to load");
        }
    },

    selectNode: (path: string, multi?: boolean) => {
        if (multi) {
            const newSelection = new Set(get().selectedNodePaths);
            newSelection.add(path);
            set({ selectedNodePaths: newSelection, lastSelectedNodePath: path });
        } else {
            set({ selectedNodePaths: new Set([path]), lastSelectedNodePath: path });
        }
    },
    
    toggleNodeSelection: (path: string) => {
        const newSelection = new Set(get().selectedNodePaths);
        if (newSelection.has(path)) {
            newSelection.delete(path);
        } else {
            newSelection.add(path);
        }
        set({ selectedNodePaths: newSelection, lastSelectedNodePath: path });
    },
    
    selectRange: (path: string, visibleNodes: string[]) => {
        const lastSelected = get().lastSelectedNodePath;
        if (!lastSelected) {
            set({ selectedNodePaths: new Set([path]), lastSelectedNodePath: path });
            return;
        }
        
        const lastIdx = visibleNodes.indexOf(lastSelected);
        const currIdx = visibleNodes.indexOf(path);
        
        if (lastIdx === -1 || currIdx === -1) {
            set({ selectedNodePaths: new Set([path]), lastSelectedNodePath: path });
            return;
        }
        
        const start = Math.min(lastIdx, currIdx);
        const end = Math.max(lastIdx, currIdx);
        
        const newSelection = new Set(get().selectedNodePaths);
        for (let i = start; i <= end; i++) {
            newSelection.add(visibleNodes[i]);
        }
        set({ selectedNodePaths: newSelection, lastSelectedNodePath: path });
    },
    
    clearSelection: () => {
        set({ selectedNodePaths: new Set(), lastSelectedNodePath: null });
    },

    // Document Management
    expandedFolders: new Set<string>(),
    dirtyFiles: {},

    toggleFolder: (path: string) => {
        const newExpanded = new Set(get().expandedFolders);
        if (newExpanded.has(path)) {
            newExpanded.delete(path);
        } else {
            newExpanded.add(path);
        }
        set({ expandedFolders: newExpanded });
    },

    updateFileContent: (id: string, content: string) => {
        set((state) => ({
            dirtyFiles: { ...state.dirtyFiles, [id]: content }
        }));
    },

    saveFile: async (id: string, path: string, content: string) => {
        try {
            await invoke('vault.write', { path, content });
            
            // Re-fetch metadata if needed or rely on watcher to update lastSyncTime
            const newDirtyFiles = { ...get().dirtyFiles };
            delete newDirtyFiles[id];
            set({ dirtyFiles: newDirtyFiles });
            
            // Manually fetch files if watcher doesn't catch it fast enough
            get().fetchFiles();
        } catch (e) {
            console.error("Failed to save file", e);
        }
    },

    createNode: async (parentPath: string, name: string, isDir: boolean) => {
        try {
            // Basic sanitization
            const safeName = name.replace(/[<>:"/\\|?*]/g, '');
            if (!safeName) return;

            // Simple join (could use a robust path join based on OS, assuming forward slash for simplicity or using Tauri's path module)
            const sep = parentPath.includes('\\') ? '\\' : '/';
            // ensure parentPath doesn't end with sep
            const cleanParent = parentPath.endsWith(sep) ? parentPath.slice(0, -1) : parentPath;
            const newPath = cleanParent ? `${cleanParent}${sep}${safeName}` : safeName;
            
            if (isDir) {
                await invoke('vault.create_dir', { path: newPath });
            } else {
                await invoke('vault.create_file', { path: newPath });
            }
            // Expand the parent folder
            const newExpanded = new Set(get().expandedFolders);
            newExpanded.add(parentPath);
            set({ expandedFolders: newExpanded });

            // Watcher will refresh, but we can proactively trigger
            get().fetchFiles();
        } catch (e) {
            console.error("Failed to create node", e);
        }
    },

    renameNode: async (oldPath: string, newPath: string) => {
        try {
            await invoke('vault.rename_path', { oldPath, newPath });
            get().fetchFiles();
        } catch (e) {
            console.error("Failed to rename node", e);
        }
    },

    deleteNodes: async (paths: string[], isDirMap: Record<string, boolean>) => {
        try {
            // Delete sequentially to avoid filesystem race conditions
            for (const path of paths) {
                await invoke('vault.delete_path', { path, isDir: !!isDirMap[path] });
            }
            
            // Clean up state
            let openFiles = get().openFiles;
            let activeFile = get().activeFile;
            let dirtyFiles = { ...get().dirtyFiles };
            
            for (const path of paths) {
                openFiles = openFiles.filter(f => f.path !== path && !f.path.startsWith(path + '/'));
                const isActiveDeleted = activeFile && (activeFile.path === path || activeFile.path.startsWith(path + '/'));
                if (isActiveDeleted) {
                    activeFile = openFiles.length > 0 ? openFiles[openFiles.length - 1] : null;
                }
                
                for (const key of Object.keys(dirtyFiles)) {
                    const openFile = get().openFiles.find(f => f.id === key);
                    if (openFile && (openFile.path === path || openFile.path.startsWith(path + '/'))) {
                        delete dirtyFiles[key];
                    }
                }
            }
            
            set({ 
                openFiles,
                activeFile,
                dirtyFiles,
                selectedNodePaths: new Set(),
                lastSelectedNodePath: null
            });
            
            get().fetchFiles();
            get().fetchGraphData();
            if (activeFile) {
                get().fetchFileLinks(activeFile.path);
            } else {
                set({ fileLinks: null });
            }
        } catch (e) {
            console.error("Failed to delete nodes", e);
        }
    },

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

        await listen<[number, number, number]>('vault:reconcile-complete', (event) => {
            const [added, deleted, modified] = event.payload;
            console.log(`Vault reconciled: +${added}, -${deleted}, ~${modified}`);
            
            // Dynamic import to avoid circular dependency if any
            import('./uiStore').then(({ useUIStore }) => {
                useUIStore.getState().addToast({
                    title: 'Index Updated',
                    message: `Reconciliation complete: ${added} added, ${deleted} deleted, ${modified} modified.`,
                    type: 'info',
                    duration: 5000
                });
            });
            
            get().fetchFiles();
        });
    },

    fetchFiles: async () => {
        if (!get().activeVault) return;
        try {
            const files = await invoke<FileNode[]>('vault.get_files');
            set({ files });
            
            // Check if active file still exists
            const active = get().activeFile;
            if (active) {
                const checkExists = (nodes: FileNode[], path: string): boolean => {
                    for (const node of nodes) {
                        if (node.path === path) return true;
                        if (node.children && checkExists(node.children, path)) return true;
                    }
                    return false;
                };
                if (!checkExists(files, active.path)) {
                    get().closeFile(active.id);
                }
            }
        } catch (e) {
            console.error("Failed to fetch files:", e);
        }
    },

    loadInitialState: async () => {
        try {
            set({ isLoading: true, error: null });
            
            // Only register listeners once — prevent duplicates on repeated calls
            if (!get().listenersInitialized) {
                await get().initListeners();
                set({ listenersInitialized: true });
            }
            
            const config = await invoke<GlobalConfig>('app.get_global_config');
            
            // Auto open last vault if it exists
            if (config.last_opened_vault_id && config.recent_vaults.length > 0) {
                const lastVault = config.recent_vaults.find(v => v.id === config.last_opened_vault_id);
                if (lastVault) {
                    try {
                        const result = await invoke<VaultOpenResult>('vault.open', { path: lastVault.path });
                        set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
                        await get().loadWorkspaceState(result.metadata.id);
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
                title: "Create New ZeeVault"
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
                title: "Open ZeeVault"
            });
            if (selected && typeof selected === 'string') {
                set({ isLoading: true });
                const result = await invoke<VaultOpenResult>('vault.open', { path: selected });
                set({ activeVault: result.metadata, globalConfig: result.config, isLoading: false });
                await get().loadWorkspaceState(result.metadata.id);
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
            await get().loadWorkspaceState(result.metadata.id);
            get().fetchFiles();
        } catch (e: any) {
            set({ error: e.toString(), isLoading: false });
        }
    },

    setActiveFile: (file: FileMetadata) => {
        set({ activeFile: file });
        get().fetchFileLinks(file.path);
        // Optionally add to openFiles if not already there
        const openFiles = get().openFiles;
        if (!openFiles.find(f => f.id === file.id)) {
            set({ openFiles: [...openFiles, file] });
        }
        get().saveWorkspaceState();
    },

    closeFile: (id: string) => {
        const openFiles = get().openFiles.filter(f => f.id !== id);
        set({ openFiles });
        if (get().activeFile?.id === id) {
            set({ activeFile: openFiles.length > 0 ? openFiles[0] : null });
        }
        get().saveWorkspaceState();
    },

    reindex: async () => {
        const activeVault = get().activeVault;
        if (!activeVault) return;
        
        try {
            const config = get().globalConfig;
            if (config && config.last_opened_vault_id) {
                const vault = config.recent_vaults.find(v => v.id === config.last_opened_vault_id);
                if (vault) {
                    await invoke('vault.reindex', { path: vault.path });
                    await invoke('vault.rebuild_search_index');
                    get().fetchFiles();
                }
            }
        } catch (e) {
            console.error("Reindex failed", e);
        }
    },

    fetchFileLinks: async (path: string) => {
        try {
            const fileLinks = await invoke<FileLinksResponse>('vault.get_file_links', { path });
            set({ fileLinks });
        } catch (e) {
            console.error("Failed to fetch file links", e);
            set({ fileLinks: null });
        }
    },

    fetchGraphData: async () => {
        try {
            const graphData = await invoke<GraphDataResponse>('vault.get_graph_data');
            set({ graphData });
        } catch (e) {
            console.error("Failed to fetch graph data", e);
            set({ graphData: null });
        }
    },

    closeVault: async () => {
        // Clear last_opened_vault_id so VaultSelector doesn't auto-reopen
        try {
            const config = get().globalConfig;
            if (config) {
                const updated = { ...config, last_opened_vault_id: null };
                await invoke('app.update_config', { config: updated });
                set({ 
                    activeVault: null, files: [], indexProgress: null, 
                    activeFile: null, openFiles: [], 
                    isSettingsOpen: false,
                    globalConfig: updated,
                    selectedNodePaths: new Set(),
                    lastSelectedNodePath: null
                });
            } else {
                set({ 
                    activeVault: null, files: [], indexProgress: null, 
                    activeFile: null, openFiles: [], 
                    isSettingsOpen: false 
                });
            }
        } catch (e) {
            console.error("Failed to clear vault config:", e);
            // Fall back to just clearing frontend state
            set({ 
                activeVault: null, files: [], indexProgress: null, 
                activeFile: null, openFiles: [], 
                isSettingsOpen: false 
            });
        }
    },
    
    setSettingsOpen: (open: boolean) => {
        set({ isSettingsOpen: open });
    },
    
    updateGlobalConfig: async (config: GlobalConfig) => {
        try {
            await invoke('app.update_config', { config });
            set({ globalConfig: config });
        } catch (e) {
            console.error("Failed to update config", e);
        }
    },
    
    renameRecentVault: async (id: string, newName: string) => {
        try {
            const config = await invoke<GlobalConfig>('vault.rename_recent', { id, newName });
            set({ globalConfig: config });
        } catch (e) {
            console.error("Failed to rename vault", e);
        }
    },
    
    removeRecentVault: async (id: string) => {
        try {
            const config = await invoke<GlobalConfig>('vault.remove_recent', { id });
            set({ globalConfig: config });
        } catch (e) {
            console.error("Failed to remove vault from history", e);
        }
    },

    updateFileTags: async (id: string, path: string, tags: string[]) => {
        try {
            const tagsJson = JSON.stringify(tags);
            await invoke('vault.update_file_tags', { path, tags: tagsJson });
            
            set((state) => {
                const updateMeta = (f: FileMetadata) => f.id === id ? { ...f, tags: tagsJson } : f;
                return {
                    openFiles: state.openFiles.map(updateMeta),
                    activeFile: state.activeFile?.id === id ? updateMeta(state.activeFile) : state.activeFile
                };
            });
        } catch (e) {
            console.error("Failed to update tags", e);
            throw e;
        }
    },

    updateFileCustomMetadata: async (id: string, path: string, metadata: Record<string, any>) => {
        try {
            const metadataJson = JSON.stringify(metadata);
            await invoke('vault.update_file_metadata', { path, metadata: metadataJson });
            
            set((state) => {
                const updateMeta = (f: FileMetadata) => f.id === id ? { ...f, custom_metadata: metadataJson } : f;
                return {
                    openFiles: state.openFiles.map(updateMeta),
                    activeFile: state.activeFile?.id === id ? updateMeta(state.activeFile) : state.activeFile
                };
            });
        } catch (e) {
            console.error("Failed to update custom metadata", e);
            throw e;
        }
    }
}));
