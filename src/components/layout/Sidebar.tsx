import { useState, useEffect, useRef } from 'react';
import { useAppStore, FileNode, FileMetadata } from '../../core/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { Search, Folder, FileText, ChevronRight, ChevronDown, Settings, Home, Network, FilePlus2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { useSearchStore } from '../../core/store/searchStore';

const FileTreeNode = ({ 
    node, 
    level = 0, 
    onContextMenu,
    onNodeClick
}: { 
    node: FileNode, 
    level?: number,
    onContextMenu: (e: React.MouseEvent, node: FileNode) => void,
    onNodeClick: (e: React.MouseEvent, node: FileNode) => void
}) => {
    const { expandedFolders, toggleFolder, activeFile, setActiveFile, renameNode, selectedNodePaths } = useAppStore(
        useShallow(state => ({
            expandedFolders: state.expandedFolders,
            toggleFolder: state.toggleFolder,
            activeFile: state.activeFile,
            setActiveFile: state.setActiveFile,
            renameNode: state.renameNode,
            selectedNodePaths: state.selectedNodePaths,
        }))
    );
    const isDir = node?.type === 'directory';
    const expanded = expandedFolders?.has?.(node?.path) || false;
    const isActive = activeFile?.path === node?.path;
    const isSelected = selectedNodePaths?.has?.(node?.path) || false;
    
    const [isRenaming, setIsRenaming] = useState(false);
    const [renameValue, setRenameValue] = useState(node?.name || '');
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (isRenaming && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isRenaming]);

    const handleRenameSubmit = async () => {
        if (renameValue.trim() && renameValue !== node.name) {
            const safeName = renameValue.replace(/[<>:"/\\|?*]/g, '');
            const sep = node.path.includes('\\') ? '\\' : '/';
            const parentPath = node.path.substring(0, node.path.lastIndexOf(sep));
            const newPath = `${parentPath}${sep}${safeName}`;
            await renameNode(node.path, newPath);
        }
        setIsRenaming(false);
    };

    return (
        <div>
            <div 
                className={`group flex items-center py-1 px-2 cursor-pointer text-sm transition-colors ${isActive ? 'bg-neutral-800 text-neutral-100' : isSelected ? 'bg-neutral-800/80 text-neutral-200' : 'text-neutral-300 hover:bg-neutral-800/50'}`}
                style={{ paddingLeft: `${level * 12 + 8}px` }}
                onClick={async (e) => {
                    onNodeClick(e, node);
                    if (!e.shiftKey && !e.ctrlKey && !e.metaKey) {
                        if (isDir) {
                            toggleFolder(node.path);
                        } else {
                            try {
                                const metadata = await invoke<FileMetadata>('vault.get_metadata', { path: node.path });
                                setActiveFile(metadata);
                            } catch (e) {
                                console.error("Failed to open file", e);
                            }
                        }
                    }
                }}
                onContextMenu={(e) => {
                    onContextMenu(e, node);
                }}
                onDoubleClick={() => setIsRenaming(true)}
            >
                <span className="mr-1 w-4 h-4 flex items-center justify-center text-neutral-500">
                    {isDir ? (
                        expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
                    ) : null}
                </span>
                <span className="mr-2 text-neutral-500 flex-shrink-0">
                    {isDir ? <Folder size={14} className={expanded ? "text-blue-400" : ""} /> : <FileText size={14} />}
                </span>
                
                {isRenaming ? (
                    <input
                        ref={inputRef}
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={handleRenameSubmit}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSubmit();
                            if (e.key === 'Escape') {
                                setRenameValue(node.name);
                                setIsRenaming(false);
                            }
                        }}
                        className="bg-neutral-950 border border-blue-500 rounded px-1 w-full text-sm outline-none text-neutral-200"
                        onClick={e => e.stopPropagation()}
                    />
                ) : (
                    <span className="truncate flex-1">{node.name}</span>
                )}
            </div>
            
            {isDir && expanded && node.children && (
                <div>
                    {node.children.map((child, i) => (
                        <FileTreeNode 
                            key={`${child.path}-${i}`} 
                            node={child} 
                            level={level + 1} 
                            onContextMenu={onContextMenu} 
                            onNodeClick={onNodeClick}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export const Sidebar = () => {
    const { 
        files = [], 
        vaultName = "", 
        closeVault, 
        createNode, 
        selectedNodePaths = new Set<string>(),
        selectNode,
        toggleNodeSelection,
        selectRange,
        expandedFolders = new Set<string>(),
        setActiveFile,
        setSettingsOpen
    } = useAppStore(
        useShallow(state => ({
            files: state.files,
            vaultName: state.activeVault?.id ? state.globalConfig?.recent_vaults?.find?.(v => v.id === state.activeVault?.id)?.name || "Unknown Vault" : "",
            closeVault: state.closeVault,
            createNode: state.createNode,
            selectedNodePaths: state.selectedNodePaths,
            selectNode: state.selectNode,
            toggleNodeSelection: state.toggleNodeSelection,
            selectRange: state.selectRange,
            expandedFolders: state.expandedFolders,
            setActiveFile: state.setActiveFile,
            setSettingsOpen: state.setSettingsOpen
        }))
    );

    const { searchQuery, searchResults, performSearch, clearSearch, setSearchQuery } = useSearchStore();
    
    const [contextMenu, setContextMenu] = useState<{ x: number, y: number, node: FileNode | null } | null>(null);
    const [confirmHome, setConfirmHome] = useState(false);

    const handleDuplicate = async () => {
        if (!contextMenu?.node) return;
        const state = useAppStore.getState();
        if (contextMenu.node.type !== 'directory') {
            try {
                const newFile = await invoke<any>('vault.duplicate_note', { path: contextMenu.node.path });
                // We don't need to manually update state, the file watcher will pick it up
                // But we can trigger a fetch files to be safe
                state.fetchFiles();
            } catch (e) {
                console.error("Duplicate failed", e);
                alert("Failed to duplicate file: " + e);
            }
        }
        setContextMenu(null);
    };

    const handleRenameNode = async () => {
        if (!contextMenu?.node) return;
        const oldName = contextMenu.node.filename;
        const newName = prompt("Rename to:", oldName);
        if (newName && newName !== oldName) {
            const parentPath = contextMenu.node.path.substring(0, contextMenu.node.path.length - oldName.length - 1);
            const newPath = parentPath ? `${parentPath}/${newName}` : newName;
            try {
                await invoke('vault.rename_path', { oldPath: contextMenu.node.path, newPath });
                useAppStore.getState().fetchFiles();
            } catch (e) {
                console.error("Rename failed", e);
                alert("Failed to rename: " + e);
            }
        }
        setContextMenu(null);
    };

    const handleMoveNode = async () => {
        if (!contextMenu?.node) return;
        const oldPath = contextMenu.node.path;
        const newParent = prompt(`Move '${contextMenu.node.filename}' to folder:\n(Leave empty for root, e.g., 'FolderA/FolderB')`, "");
        
        if (newParent !== null) {
            let newPath = "";
            if (newParent.trim() === "") {
                newPath = contextMenu.node.filename;
            } else {
                newPath = `${newParent.trim()}/${contextMenu.node.filename}`;
            }
            
            if (newPath !== oldPath) {
                try {
                    await invoke('vault.rename_path', { oldPath, newPath });
                    useAppStore.getState().fetchFiles();
                } catch (e) {
                    console.error("Move failed", e);
                    alert("Failed to move: " + e);
                }
            }
        }
        setContextMenu(null);
    };

    const handleDeleteNode = async () => {
        if (!contextMenu?.node) return;
        
        let pathsToDelete: string[] = [];
        
        if (selectedNodePaths && selectedNodePaths.has(contextMenu.node.path) && selectedNodePaths.size > 1) {
            // Batch delete
            pathsToDelete = Array.from(selectedNodePaths);
        } else {
            pathsToDelete = [contextMenu.node.path];
        }

        const confirmMsg = pathsToDelete.length > 1 
            ? `Are you sure you want to delete ${pathsToDelete.length} items?`
            : `Are you sure you want to delete '${contextMenu.node.filename}'?`;

        if (confirm(confirmMsg)) {
            try {
                await invoke('vault.batch_delete', { paths: pathsToDelete });
                const store = useAppStore.getState();
                pathsToDelete.forEach(p => store.closeFile(p));
                store.fetchFiles();
            } catch (e) {
                console.error("Delete failed", e);
                alert("Failed to delete: " + e);
            }
        }
        setContextMenu(null);
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        setContextMenu(null);
    };

    const getVisibleNodes = (nodes: FileNode[], expanded: Set<string>): string[] => {
        let visible: string[] = [];
        for (const n of nodes) {
            visible.push(n.path);
            if (n.type === 'directory' && expanded.has(n.path) && n.children) {
                visible = visible.concat(getVisibleNodes(n.children, expanded));
            }
        }
        return visible;
    };

    const handleNodeClick = (e: React.MouseEvent, node: FileNode) => {
        if (e.shiftKey) {
            const visibleNodes = getVisibleNodes(files, expandedFolders);
            selectRange(node.path, visibleNodes);
        } else if (e.ctrlKey || e.metaKey) {
            toggleNodeSelection(node.path);
        } else {
            selectNode(node.path, false);
        }
    };

    // Click outside to close context menu
    useEffect(() => {
        const handleClickOutside = () => setContextMenu(null);
        window.addEventListener('click', handleClickOutside);
        return () => window.removeEventListener('click', handleClickOutside);
    }, []);

    const handleContextMenu = (e: React.MouseEvent, node: FileNode | null = null) => {
        e.preventDefault();
        e.stopPropagation();
        if (node && !selectedNodePaths?.has?.(node.path)) {
            selectNode(node.path, false);
        }
        setContextMenu({ x: e.clientX, y: e.clientY, node });
    };

    const handleCreateNew = (isDir: boolean) => {
        if (!contextMenu) return;
        
        let parentPath = "";
        if (contextMenu.node) {
            if (contextMenu.node.type === 'directory') {
                parentPath = contextMenu.node.path;
            } else {
                const sep = contextMenu.node.path.includes('\\') ? '\\' : '/';
                const lastIdx = contextMenu.node.path.lastIndexOf(sep);
                parentPath = lastIdx >= 0 ? contextMenu.node.path.substring(0, lastIdx) : "";
            }
        }
        
        const name = prompt(`Enter name for new ${isDir ? 'folder' : 'file'}:`);
        if (name) {
            createNode(parentPath, name + (isDir ? "" : ".md"), isDir);
        }
    };

    // Shared delete handler — reads from store at invocation time to avoid stale closure
    const deleteSelectedItems = () => {
        // Read current state directly from store to avoid capturing stale references
        const state = useAppStore.getState();
        const currentSelection = state.selectedNodePaths;
        const currentFiles = state.files;
        if (!currentSelection || currentSelection.size === 0) return;
        
        const pathsToDelete = Array.from(currentSelection);
        
        const findNode = (nodes: FileNode[], targetPath: string): FileNode | null => {
            for (const n of nodes) {
                if (n.path === targetPath) return n;
                if (n.children) {
                    const found = findNode(n.children, targetPath);
                    if (found) return found;
                }
            }
            return null;
        };
        
        const isDirMap: Record<string, boolean> = {};
        for (const path of pathsToDelete) {
            const node = findNode(currentFiles, path);
            if (node) {
                isDirMap[path] = node.type === 'directory';
            }
        }
        
        const promptMsg = pathsToDelete.length === 1 
            ? `Move "${findNode(currentFiles, pathsToDelete[0])?.name || 'Item'}" to Trash?`
            : `Move ${pathsToDelete.length} items to Trash?`;

        if (confirm(promptMsg)) {
            state.deleteNodes(pathsToDelete, isDirMap).then(() => {
                state.clearSelection();
            });
        }
    };

    // IMPORTANT: empty dep array — reads store state at call time, no stale closure issue
    useEffect(() => {
        const handleGlobalKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Delete' || e.key === 'Backspace') {
                const activeEl = document.activeElement;
                if (activeEl) {
                    const tag = activeEl.tagName.toLowerCase();
                    if (tag === 'input' || tag === 'textarea' || (activeEl as HTMLElement).isContentEditable) {
                        return; 
                    }
                }
                
                // Read from store at call time, not from closed-over state
                if ((useAppStore.getState().selectedNodePaths?.size || 0) > 0) {
                    deleteSelectedItems();
                }
            }
        };
        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, []); // empty deps — no Set/array refs that change every render

    return (
        <div 
            className="w-full h-full bg-neutral-900 border-r border-neutral-800 flex flex-col relative"
            onContextMenu={(e) => handleContextMenu(e, null)}
        >
            <div 
                className="p-4 border-b border-neutral-800 flex items-center justify-between cursor-pointer hover:bg-neutral-800 transition-colors"
                onClick={() => closeVault()}
                title="Switch Vault"
            >
                <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-0.5">Current Vault</span>
                    <span className="font-medium text-neutral-200 truncate">{vaultName}</span>
                </div>
                <ChevronDown size={16} className="text-neutral-500 flex-shrink-0 ml-2" />
            </div>

            <div className="p-4 border-b border-neutral-800">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" size={16} />
                    <input 
                        type="text" 
                        placeholder="Search workspace..."
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            if (e.target.value.length > 0) {
                                performSearch(e.target.value);
                            } else {
                                clearSearch();
                            }
                        }}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-md py-1.5 pl-9 pr-3 text-sm text-neutral-200 focus:outline-none focus:border-neutral-700"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget) useAppStore.getState().clearSelection(); }}>
                {searchQuery ? (
                    <div className="p-2">
                        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-2 mt-2">Search Results</div>
                        {searchResults.length === 0 ? (
                            <div className="text-neutral-500 text-sm px-2 italic">No matches found.</div>
                        ) : (
                            searchResults.map(result => (
                                <div 
                                    key={result.id}
                                    onClick={() => setActiveFile(result)}
                                    className="flex items-center hover:bg-neutral-800 py-1.5 px-2 cursor-pointer text-sm text-neutral-300 rounded"
                                >
                                    <FileText size={14} className="mr-2 text-neutral-500 flex-shrink-0" />
                                    <div className="flex flex-col overflow-hidden">
                                        <span className="truncate">{result.filename}</span>
                                        <span className="text-[10px] text-neutral-500 truncate">{result.path}</span>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                ) : (
                    <div className="p-2 pb-6">
                        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-2 mt-2">Explorer</div>
                        {files.length === 0 ? (
                            <div className="p-4 flex flex-col items-center justify-center h-40 text-center animate-in fade-in duration-500">
                                <div className="p-3 bg-neutral-800/50 rounded-full mb-3 transition-transform hover:scale-110 hover:bg-neutral-800 duration-300">
                                    <FilePlus2 size={20} className="text-neutral-500 transition-colors hover:text-blue-400" />
                                </div>
                                <p className="text-sm font-medium text-neutral-300">Vault is empty</p>
                                <p className="text-xs mt-1.5 max-w-[160px] text-neutral-500">Right click to create files or folders.</p>
                            </div>
                        ) : (
                            files.map((file, i) => (
                                <FileTreeNode 
                                    key={`${file.path}-${i}`} 
                                    node={file} 
                                    onContextMenu={handleContextMenu} 
                                    onNodeClick={handleNodeClick}
                                />
                            ))
                        )}
                    </div>
                )}
            </div>

            <div className="border-t border-neutral-800">
                {confirmHome ? (
                    <div className="px-4 py-3 flex items-center gap-2 bg-neutral-800">
                        <span className="text-xs text-neutral-300 flex-1">Keluar dari vault?</span>
                        <button
                            className="text-xs px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white transition-colors"
                            onClick={() => { setConfirmHome(false); closeVault(); }}
                        >
                            Ya
                        </button>
                        <button
                            className="text-xs px-2 py-1 rounded bg-neutral-700 hover:bg-neutral-600 text-neutral-300 transition-colors"
                            onClick={() => setConfirmHome(false)}
                        >
                            Batal
                        </button>
                    </div>
                ) : (
                    <div
                        className="px-4 py-3 cursor-pointer hover:bg-neutral-800 flex items-center gap-3 text-neutral-400 hover:text-blue-400 transition-colors"
                        onClick={() => setConfirmHome(true)}
                        title="Kembali ke halaman utama"
                    >
                        <Home size={18} />
                        <span className="text-sm font-medium">Home</span>
                    </div>
                )}
                <div 
                    className="px-4 py-3 cursor-pointer hover:bg-neutral-800 flex items-center gap-3 text-neutral-400 hover:text-purple-400 transition-colors"
                    onClick={() => {
                        // In a real flexlayout implementation with dynamic tabs, we would call addTab here.
                        // For now, it's available in the default layout.
                        alert("Global Graph is available as a tab in your workspace.");
                    }}
                    title="Global Graph"
                >
                    <Network size={18} />
                    <span className="text-sm font-medium">Graph View</span>
                </div>
                <div 
                    className="px-4 py-3 cursor-pointer hover:bg-neutral-800 flex items-center gap-3 text-neutral-400 hover:text-neutral-200 transition-colors"
                    onClick={() => setSettingsOpen(true)}
                >
                    <Settings size={18} />
                    <span className="text-sm font-medium">Settings</span>
                </div>
            </div>

            {/* Context Menu Overlay */}
            {contextMenu && (
                <div 
                    className="fixed bg-neutral-800 border border-neutral-700 rounded-md shadow-lg py-1 z-50 text-sm min-w-[160px]"
                    style={{ top: contextMenu.y, left: contextMenu.x }}
                >
                    <div 
                        className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200"
                        onClick={() => handleCreateNew(false)}
                    >
                        New Note
                    </div>
                    <div 
                        className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200"
                        onClick={() => handleCreateNew(true)}
                    >
                        New Folder
                    </div>
                    {contextMenu.node && (
                        <>
                            <div className="border-t border-neutral-700 my-1"></div>
                            <div 
                                className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200"
                                onClick={handleRenameNode}
                            >
                                Rename
                            </div>
                            <div 
                                className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200"
                                onClick={handleMoveNode}
                            >
                                Move
                            </div>
                            <div 
                                className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200"
                                onClick={handleDuplicateNode}
                            >
                                Duplicate
                            </div>
                            {!contextMenu.node.type || contextMenu.node.type === 'file' ? (
                                <>
                                    <div 
                                        className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200"
                                        onClick={() => copyToClipboard(contextMenu.node?.path || '')}
                                    >
                                        Copy Path
                                    </div>
                                    <div 
                                        className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200"
                                        onClick={() => {
                                            const name = contextMenu.node?.filename.replace(/\.md$/, '') || '';
                                            copyToClipboard(`[[${name}]]`);
                                        }}
                                    >
                                        Copy WikiLink
                                    </div>
                                </>
                            ) : null}
                            <div className="border-t border-neutral-700 my-1"></div>
                            <div 
                                className="px-4 py-1.5 hover:bg-red-600 cursor-pointer text-red-400 hover:text-white"
                                onClick={handleDeleteNode}
                            >
                                {selectedNodePaths?.has(contextMenu.node.path) && selectedNodePaths.size > 1 ? `Delete ${selectedNodePaths.size} items` : 'Delete'}
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
