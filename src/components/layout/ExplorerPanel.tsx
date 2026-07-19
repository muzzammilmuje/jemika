import { useState, useEffect, useRef } from 'react';
import { useAppStore, FileNode, FileMetadata } from '../../core/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { Folder, FileText, ChevronRight, ChevronDown, FilePlus2 } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';

export const FileTreeNode = ({ 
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

export const ExplorerPanel = () => {
    const { 
        files = [], 
        createNode, 
        selectedNodePaths = new Set<string>(),
        selectNode,
        toggleNodeSelection,
        selectRange,
        expandedFolders = new Set<string>()
    } = useAppStore(
        useShallow(state => ({
            files: state.files,
            createNode: state.createNode,
            selectedNodePaths: state.selectedNodePaths,
            selectNode: state.selectNode,
            toggleNodeSelection: state.toggleNodeSelection,
            selectRange: state.selectRange,
            expandedFolders: state.expandedFolders
        }))
    );

    const [contextMenu, setContextMenu] = useState<{ x: number, y: number, node: FileNode | null } | null>(null);

    const handleDuplicate = async () => {
        if (!contextMenu?.node) return;
        const state = useAppStore.getState();
        if (contextMenu.node.type !== 'directory') {
            try {
                await invoke<any>('vault.duplicate_note', { path: contextMenu.node.path });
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
        const oldName = contextMenu.node.name;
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
        const newParent = prompt(`Move '${contextMenu.node.name}' to folder:\n(Leave empty for root, e.g., 'FolderA/FolderB')`, "");
        
        if (newParent !== null) {
            let newPath = "";
            if (newParent.trim() === "") {
                newPath = contextMenu.node.name;
            } else {
                newPath = `${newParent.trim()}/${contextMenu.node.name}`;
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
            pathsToDelete = Array.from(selectedNodePaths);
        } else {
            pathsToDelete = [contextMenu.node.path];
        }

        const confirmMsg = pathsToDelete.length > 1 
            ? `Are you sure you want to delete ${pathsToDelete.length} items?`
            : `Are you sure you want to delete '${contextMenu.node.name}'?`;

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

    const deleteSelectedItems = () => {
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
                if ((useAppStore.getState().selectedNodePaths?.size || 0) > 0) {
                    deleteSelectedItems();
                }
            }
        };
        window.addEventListener('keydown', handleGlobalKeyDown);
        return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, []);

    return (
        <div 
            className="w-full h-full flex flex-col relative"
            onContextMenu={(e) => handleContextMenu(e, null)}
        >
            <div className="flex-1 overflow-y-auto" onClick={(e) => { if (e.target === e.currentTarget) useAppStore.getState().clearSelection(); }}>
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
            </div>

            {/* Context Menu Overlay */}
            {contextMenu && (
                <div 
                    className="fixed bg-neutral-800 border border-neutral-700 rounded-md shadow-lg py-1 z-50 text-sm min-w-[160px]"
                    style={{ top: contextMenu.y, left: contextMenu.x }}
                >
                    <div className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200" onClick={() => handleCreateNew(false)}>New Note</div>
                    <div className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200" onClick={() => handleCreateNew(true)}>New Folder</div>
                    {contextMenu.node && (
                        <>
                            <div className="border-t border-neutral-700 my-1"></div>
                            <div className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200" onClick={handleRenameNode}>Rename</div>
                            <div className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200" onClick={handleMoveNode}>Move</div>
                            <div className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200" onClick={handleDuplicate}>Duplicate</div>
                            {!contextMenu.node.type || contextMenu.node.type === 'file' ? (
                                <>
                                    <div className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200" onClick={() => copyToClipboard(contextMenu.node?.path || '')}>Copy Path</div>
                                    <div className="px-4 py-1.5 hover:bg-neutral-700 cursor-pointer text-neutral-200" onClick={() => {
                                        const name = contextMenu.node?.name.replace(/\.md$/, '') || '';
                                        copyToClipboard(`[[${name}]]`);
                                    }}>Copy WikiLink</div>
                                </>
                            ) : null}
                            <div className="border-t border-neutral-700 my-1"></div>
                            <div className="px-4 py-1.5 hover:bg-red-600 cursor-pointer text-red-400 hover:text-white" onClick={handleDeleteNode}>
                                {selectedNodePaths?.has(contextMenu.node.path) && selectedNodePaths.size > 1 ? `Delete ${selectedNodePaths.size} items` : 'Delete'}
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};
