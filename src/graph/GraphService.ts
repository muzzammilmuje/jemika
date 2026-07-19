import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { GraphData, GraphNode, GraphEdge, RawGraphData } from './types';

class GraphServiceClass {
    private cachedGraph: GraphData | null = null;
    private isLoading: boolean = false;
    private subscribers: ((data: GraphData) => void)[] = [];

    constructor() {
        this.initListeners();
    }

    private async initListeners() {
        await listen('vault:sync-complete', () => {
            this.refreshGraph();
        });
        await listen('vault:file-modified', () => {
            this.refreshGraph();
        });
    }

    /**
     * Subscribe to graph updates
     */
    public subscribe(callback: (data: GraphData) => void) {
        this.subscribers.push(callback);
        return () => {
            this.subscribers = this.subscribers.filter(cb => cb !== callback);
        };
    }

    private notifySubscribers(data: GraphData) {
        this.subscribers.forEach(cb => cb(data));
    }

    /**
     * Parse raw data from Rust into rich GraphData
     */
    private parseRawData(rawData: RawGraphData): GraphData {
        const nodesMap = new Map<string, GraphNode>();
        
        // 1. Initialize nodes
        rawData.nodes.forEach(rawNode => {
            let parsedTags: string[] = [];
            if (rawNode.tags) {
                try {
                    parsedTags = JSON.parse(rawNode.tags);
                    if (!Array.isArray(parsedTags)) parsedTags = rawNode.tags.split(',').map(t => t.trim());
                } catch {
                    parsedTags = rawNode.tags.split(',').map(t => t.trim());
                }
            }

            nodesMap.set(rawNode.id, {
                id: rawNode.id,
                path: rawNode.id,
                label: rawNode.title,
                degree: 0,
                incoming: 0,
                outgoing: 0,
                tags: parsedTags,
                isCurrent: false,
                isPinned: false,
                metadata: rawNode.metadata,
                val: 1 // Default size
            });
        });

        const links: GraphEdge[] = [];
        
        // 2. Process edges and calculate degrees
        rawData.edges.forEach(rawEdge => {
            // Only add links where both source and target exist
            if (nodesMap.has(rawEdge.source) && nodesMap.has(rawEdge.target)) {
                links.push({
                    source: rawEdge.source,
                    target: rawEdge.target,
                    link_type: rawEdge.link_type || undefined
                });

                const sourceNode = nodesMap.get(rawEdge.source)!;
                const targetNode = nodesMap.get(rawEdge.target)!;

                sourceNode.outgoing += 1;
                sourceNode.degree += 1;
                
                targetNode.incoming += 1;
                targetNode.degree += 1;
            }
        });

        // 3. Size nodes based on degree
        nodesMap.forEach(node => {
            node.val = Math.max(1, Math.min(10, 1 + Math.log2(node.degree + 1)));
        });

        return {
            nodes: Array.from(nodesMap.values()),
            links
        };
    }

    /**
     * Loads the entire graph from the SQLite backend via Tauri
     */
    public async loadEntireGraph(forceRefresh = false): Promise<GraphData> {
        if (this.cachedGraph && !forceRefresh) {
            return this.cachedGraph;
        }

        if (this.isLoading) {
            // Wait for existing load to finish (simple polling for now)
            while (this.isLoading) {
                await new Promise(r => setTimeout(r, 100));
            }
            return this.cachedGraph || { nodes: [], links: [] };
        }

        try {
            this.isLoading = true;
            const rawData = await invoke<RawGraphData>('vault.get_graph_data');
            this.cachedGraph = this.parseRawData(rawData);
            this.notifySubscribers(this.cachedGraph);
            return this.cachedGraph;
        } catch (error) {
            console.error("Failed to load entire graph:", error);
            return { nodes: [], links: [] };
        } finally {
            this.isLoading = false;
        }
    }

    /**
     * Refreshes the graph from the backend
     */
    public async refreshGraph(): Promise<void> {
        await this.loadEntireGraph(true);
    }

    /**
     * Search nodes by filename, path or tags
     */
    public async searchNodes(query: string): Promise<GraphNode[]> {
        const graph = await this.loadEntireGraph();
        if (!query) return graph.nodes;
        
        const q = query.toLowerCase();
        return graph.nodes.filter(n => 
            n.label.toLowerCase().includes(q) || 
            n.path.toLowerCase().includes(q) ||
            n.tags.some(t => t.toLowerCase().includes(q))
        );
    }

    /**
     * Load neighborhood for a specific file up to a given depth
     */
    public async loadNeighborhood(fileId: string, depth: number): Promise<GraphData> {
        const fullGraph = await this.loadEntireGraph();
        
        // Ensure starting node exists
        const startNode = fullGraph.nodes.find(n => n.id === fileId);
        if (!startNode) return { nodes: [], links: [] };

        const visitedNodes = new Set<string>();
        const queue: { id: string; currentDepth: number }[] = [{ id: fileId, currentDepth: 0 }];
        visitedNodes.add(fileId);
        
        const resultEdges = new Set<GraphEdge>();

        // Breadth-First Search up to `depth`
        while (queue.length > 0) {
            const { id, currentDepth } = queue.shift()!;
            
            if (currentDepth >= depth) continue;

            // Find all edges connected to `id`
            for (const link of fullGraph.links) {
                // Determine source/target from link objects (which might be hydrated by react-force-graph)
                const sourceId = typeof link.source === 'object' ? (link.source as any).id : link.source;
                const targetId = typeof link.target === 'object' ? (link.target as any).id : link.target;

                if (sourceId === id || targetId === id) {
                    resultEdges.add(link);
                    
                    const neighborId = sourceId === id ? targetId : sourceId;
                    if (!visitedNodes.has(neighborId)) {
                        visitedNodes.add(neighborId);
                        queue.push({ id: neighborId, currentDepth: currentDepth + 1 });
                    }
                }
            }
        }

        // Filter nodes that were visited
        const resultNodes = fullGraph.nodes
            .filter(n => visitedNodes.has(n.id))
            .map(n => ({ ...n, isCurrent: n.id === fileId })); // Highlight the center node

        return {
            nodes: resultNodes,
            links: Array.from(resultEdges)
        };
    }
}

export const GraphService = new GraphServiceClass();
