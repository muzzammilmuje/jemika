export type LayoutType = 'Force' | 'Radial' | 'Circular' | 'Hierarchical' | 'Organic';

export interface LayoutOptions {
    type: LayoutType;
    linkDistance: number;
    chargeStrength: number;
    centerStrength: number;
}

export const defaultLayoutOptions: LayoutOptions = {
    type: 'Force',
    linkDistance: 40,
    chargeStrength: -150,
    centerStrength: 0.1,
};

/**
 * Currently only Force layout is natively supported by react-force-graph
 * Future layouts would manipulate the (x, y) coordinates of nodes before rendering
 * or by using custom d3-force forces.
 */
export function applyLayoutConfig(fgRef: any, options: LayoutOptions) {
    if (!fgRef || !fgRef.current) return;

    const fg = fgRef.current;
    
    // Apply Force simulation parameters
    if (options.type === 'Force') {
        fg.d3Force('link')?.distance(options.linkDistance);
        fg.d3Force('charge')?.strength(options.chargeStrength);
        fg.d3Force('center')?.strength(options.centerStrength);
        
        // Re-heat simulation
        fg.d3ReheatSimulation();
    }
}
