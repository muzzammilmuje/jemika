import { GraphData } from './types';
import { GraphFiltersState } from './GraphStore';

export function applyGraphFilters(data: GraphData, filters: GraphFiltersState): GraphData {
    let filteredNodes = data.nodes;

    // 1. Minimum Degree Filter
    if (filters.minDegree > 0) {
        filteredNodes = filteredNodes.filter(n => n.degree >= filters.minDegree);
    }

    // 2. Hide Orphans Filter
    if (filters.hideOrphans) {
        filteredNodes = filteredNodes.filter(n => n.degree > 0);
    }

    // 3. Tag Filter
    if (filters.tags && filters.tags.length > 0) {
        filteredNodes = filteredNodes.filter(n => {
            if (!n.tags) return false;
            return filters.tags.some(tag => n.tags.includes(tag));
        });
    }

    // 4. Search Query Filter
    if (filters.searchQuery && filters.searchQuery.trim() !== '') {
        const q = filters.searchQuery.toLowerCase();
        filteredNodes = filteredNodes.filter(n => 
            n.label.toLowerCase().includes(q) || 
            n.path.toLowerCase().includes(q)
        );
    }

    // Create a Set of valid node IDs for fast lookup
    const validNodeIds = new Set(filteredNodes.map(n => n.id));

    // 5. Filter Edges (keep only edges where both source and target are in the filtered nodes)
    const filteredEdges = data.links.filter(edge => {
        const sourceId = typeof edge.source === 'object' ? (edge.source as any).id : edge.source;
        const targetId = typeof edge.target === 'object' ? (edge.target as any).id : edge.target;
        return validNodeIds.has(sourceId) && validNodeIds.has(targetId);
    });

    return {
        nodes: filteredNodes,
        links: filteredEdges
    };
}
