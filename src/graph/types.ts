export interface GraphNode {
    id: string;
    path: string;
    label: string;
    degree: number;
    incoming: number;
    outgoing: number;
    tags: string[];
    isCurrent: boolean;
    isPinned: boolean;
    metadata?: any;
    
    // Additional fields used by react-force-graph
    x?: number;
    y?: number;
    z?: number;
    vx?: number;
    vy?: number;
    vz?: number;
    fx?: number;
    fy?: number;
    fz?: number;
    color?: string;
    val?: number; // Size
}

export interface GraphEdge {
    source: string;
    target: string;
    link_type?: string;
    
    // Custom properties for styling
    color?: string;
    width?: number;
}

export interface RawGraphData {
    nodes: {
        id: string;
        title: string;
        tags: string | null;
        metadata: string | null;
    }[];
    edges: {
        source: string;
        target: string;
        link_type: string | null;
    }[];
}

export interface GraphData {
    nodes: GraphNode[];
    links: GraphEdge[]; // react-force-graph uses 'links' instead of 'edges'
}
