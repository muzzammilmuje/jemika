import { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import { GraphCanvas } from './GraphCanvas';
import { GraphToolbar } from './GraphToolbar';
import { GraphSidebar } from './GraphSidebar';
import { GraphService } from '../../graph/GraphService';
import { GraphData, GraphNode } from '../../graph/types';
import { useGraphStore } from '../../graph/GraphStore';
import { applyGraphFilters } from '../../graph/GraphFilters';
import { useAppStore, FileMetadata } from '../../core/store/appStore';
import { invoke } from '@tauri-apps/api/core';

export const GraphView = () => {
    const { filters, setSelectedNode } = useGraphStore();
    const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
    const fgRef = useRef<any>(null);

    // Context Menu State
    const [contextMenu, setContextMenu] = useState<{ x: number, y: number, node: GraphNode | null } | null>(null);

    useEffect(() => {
        const loadData = async () => {
            const data = await GraphService.loadEntireGraph();
            setGraphData(data);
        };
        loadData();

        const unsubscribe = GraphService.subscribe((data) => {
            setGraphData(data);
        });

        return () => unsubscribe();
    }, []);

    // Filter Data
    const filteredData = useMemo(() => {
        return applyGraphFilters(graphData, filters);
    }, [graphData, filters]);

    // Graph interactions
    const handleZoomIn = useCallback(() => {
        if (fgRef.current) {
            const currentZoom = fgRef.current.zoom();
            fgRef.current.zoom(currentZoom * 1.5, 400);
        }
    }, []);

    const handleZoomOut = useCallback(() => {
        if (fgRef.current) {
            const currentZoom = fgRef.current.zoom();
            fgRef.current.zoom(currentZoom / 1.5, 400);
        }
    }, []);

    const handleFitView = useCallback(() => {
        if (fgRef.current) {
            fgRef.current.zoomToFit(400, 20);
        }
    }, []);

    const handleResetCamera = useCallback(() => {
        if (fgRef.current) {
            fgRef.current.centerAt(0, 0, 400);
            fgRef.current.zoom(1, 400);
        }
    }, []);

    const handleNodeClick = useCallback(async (node: GraphNode) => {
        setSelectedNode(node.id);
        const { setActiveFile } = useAppStore.getState();
        try {
            const metadata = await invoke<FileMetadata>('vault.get_metadata', { path: node.path });
            setActiveFile(metadata);
        } catch (e) {
            console.error("Failed to open file", e);
        }
    }, [setSelectedNode]);

    const handleNodeDoubleClick = useCallback((node: GraphNode) => {
        if (fgRef.current) {
            fgRef.current.centerAt(node.x, node.y, 400);
            fgRef.current.zoom(4, 400);
        }
    }, []);

    const handleNodeRightClick = useCallback((node: GraphNode, e: MouseEvent) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, node });
    }, []);

    const closeContextMenu = useCallback(() => {
        setContextMenu(null);
    }, []);

    useEffect(() => {
        window.addEventListener('click', closeContextMenu);
        return () => window.removeEventListener('click', closeContextMenu);
    }, [closeContextMenu]);

    return (
        <div className="w-full h-full flex flex-row relative overflow-hidden bg-[#0a0a0a]">
            {/* Graph Area */}
            <div className="flex-1 relative">
                <GraphToolbar 
                    onZoomIn={handleZoomIn}
                    onZoomOut={handleZoomOut}
                    onFitView={handleFitView}
                    onResetCamera={handleResetCamera}
                />
                
                <GraphCanvas
                    data={filteredData}
                    fgRef={fgRef}
                    onNodeClick={handleNodeClick}
                    onNodeDoubleClick={handleNodeDoubleClick}
                    onNodeRightClick={handleNodeRightClick}
                    onBackgroundClick={() => setSelectedNode(null)}
                />

                {/* Graph Stats Overlay */}
                <div className="absolute bottom-4 left-4 bg-neutral-900/80 border border-neutral-800 rounded px-2 py-1 text-xs text-neutral-400">
                    {filteredData.nodes.length} nodes, {filteredData.links.length} edges
                </div>
            </div>

            {/* Sidebar */}
            <GraphSidebar />

            {/* Context Menu */}
            {contextMenu && contextMenu.node && (
                <div 
                    className="fixed bg-neutral-800 border border-neutral-700 rounded-md shadow-lg py-1 z-50 text-sm min-w-[160px]"
                    style={{ top: contextMenu.y, left: contextMenu.x }}
                >
                    <div 
                        className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200"
                        onClick={() => {
                            handleNodeClick(contextMenu.node!);
                            closeContextMenu();
                        }}
                    >
                        Open Note
                    </div>
                    <div 
                        className="px-4 py-1.5 hover:bg-blue-600 cursor-pointer text-neutral-200"
                        onClick={async () => {
                            const { activeVault } = useAppStore.getState();
                            if (activeVault) {
                                await navigator.clipboard.writeText(contextMenu.node!.path);
                            }
                            closeContextMenu();
                        }}
                    >
                        Copy Path
                    </div>
                    <div 
                        className="px-4 py-1.5 hover:bg-yellow-600 cursor-pointer text-neutral-200"
                        onClick={() => {
                            const newName = prompt("Enter new name for this file:", contextMenu.node!.label);
                            if (newName && newName !== contextMenu.node!.label) {
                                const oldPath = contextMenu.node!.path;
                                const newPath = oldPath.substring(0, oldPath.lastIndexOf('/') + 1) + newName + (oldPath.endsWith('.md') && !newName.endsWith('.md') ? '.md' : '');
                                useAppStore.getState().renameNode(oldPath, newPath);
                            }
                            closeContextMenu();
                        }}
                    >
                        Rename
                    </div>
                    <div 
                        className="px-4 py-1.5 hover:bg-red-600 cursor-pointer text-neutral-200"
                        onClick={() => {
                            if (confirm(`Are you sure you want to delete ${contextMenu.node!.label}?`)) {
                                useAppStore.getState().deleteNodes([contextMenu.node!.path], {});
                            }
                            closeContextMenu();
                        }}
                    >
                        Delete
                    </div>
                </div>
            )}
        </div>
    );
};
