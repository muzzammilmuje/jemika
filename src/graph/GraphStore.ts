import { create } from 'zustand';

export interface GraphFiltersState {
    hideOrphans: boolean;
    minDegree: number;
    tags: string[];
    searchQuery: string;
}

export interface GraphState {
    selectedNodeId: string | null;
    hoveredNodeId: string | null;
    filters: GraphFiltersState;
    physicsEnabled: boolean;
    labelsEnabled: boolean;
    localGraphDepth: number;
    
    // Actions
    setSelectedNode: (id: string | null) => void;
    setHoveredNode: (id: string | null) => void;
    setFilters: (filters: Partial<GraphFiltersState>) => void;
    setPhysicsEnabled: (enabled: boolean) => void;
    setLabelsEnabled: (enabled: boolean) => void;
    setLocalGraphDepth: (depth: number) => void;
    resetFilters: () => void;
}

const initialFilters: GraphFiltersState = {
    hideOrphans: false,
    minDegree: 0,
    tags: [],
    searchQuery: '',
};

export const useGraphStore = create<GraphState>((set) => ({
    selectedNodeId: null,
    hoveredNodeId: null,
    filters: initialFilters,
    physicsEnabled: true,
    labelsEnabled: true,
    localGraphDepth: 1,

    setSelectedNode: (id) => set({ selectedNodeId: id }),
    setHoveredNode: (id) => set({ hoveredNodeId: id }),
    setFilters: (newFilters) => set((state) => ({ 
        filters: { ...state.filters, ...newFilters } 
    })),
    setPhysicsEnabled: (enabled) => set({ physicsEnabled: enabled }),
    setLabelsEnabled: (enabled) => set({ labelsEnabled: enabled }),
    setLocalGraphDepth: (depth) => set({ localGraphDepth: depth }),
    resetFilters: () => set({ filters: initialFilters }),
}));
