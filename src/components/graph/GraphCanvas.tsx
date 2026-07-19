import { useEffect, useRef, useCallback } from 'react';
import ForceGraph2D from 'react-force-graph-2d';
import { GraphData, GraphNode } from '../../graph/types';
import { useGraphStore } from '../../graph/GraphStore';

interface GraphCanvasProps {
    data: GraphData;
    fgRef?: React.MutableRefObject<any>;
    onNodeClick?: (node: GraphNode) => void;
    onNodeRightClick?: (node: GraphNode, e: MouseEvent) => void;
    onNodeDoubleClick?: (node: GraphNode) => void;
    onBackgroundClick?: (e: MouseEvent) => void;
}

export const GraphCanvas = ({
    data,
    fgRef,
    onNodeClick,
    onNodeRightClick,
    onBackgroundClick
}: GraphCanvasProps) => {
    const { hoveredNodeId, selectedNodeId, setHoveredNode, physicsEnabled, labelsEnabled } = useGraphStore();
    const defaultRef = useRef<any>(null);
    const graphRef = fgRef || defaultRef;

    // Handle node hover
    const handleNodeHover = useCallback((node: GraphNode | null) => {
        if (node) {
            document.body.style.cursor = 'pointer';
            setHoveredNode(node.id);
        } else {
            document.body.style.cursor = 'default';
            setHoveredNode(null);
        }
    }, [setHoveredNode]);

    // Custom node rendering for labels and glow
    const paintNode = useCallback((node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
        const isSelected = node.id === selectedNodeId;
        const isHovered = node.id === hoveredNodeId;
        const isCurrent = node.isCurrent;
        
        // Base color
        const baseColor = isCurrent ? '#3b82f6' : (node.color || '#888888');
        const nodeSize = node.val || 2;

        // Draw glow if selected or hovered
        if (isSelected || isHovered || isCurrent) {
            ctx.beginPath();
            ctx.arc(node.x, node.y, nodeSize + 2, 0, 2 * Math.PI, false);
            ctx.fillStyle = isCurrent ? 'rgba(59, 130, 246, 0.4)' : 'rgba(255, 255, 255, 0.2)';
            ctx.fill();
        }

        // Draw node
        ctx.beginPath();
        ctx.arc(node.x, node.y, nodeSize, 0, 2 * Math.PI, false);
        ctx.fillStyle = isSelected ? '#ffffff' : baseColor;
        ctx.fill();

        // Draw outline
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 0.5;
        ctx.stroke();

        // Draw label if enabled and zoomed in enough (or hovered/selected)
        if (labelsEnabled) {
            const fontSize = Math.max(12 / globalScale, 2);
            if (globalScale > 1.5 || isHovered || isSelected || isCurrent) {
                ctx.font = `${fontSize}px Sans-Serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = isSelected || isHovered ? '#ffffff' : '#a3a3a3';
                ctx.fillText(node.label, node.x, node.y + nodeSize + fontSize);
            }
        }
    }, [selectedNodeId, hoveredNodeId, labelsEnabled]);

    // Enable/disable physics dynamically
    useEffect(() => {
        if (graphRef.current) {
            if (physicsEnabled) {
                graphRef.current.d3ReheatSimulation();
            } else {
                graphRef.current.d3Force('charge', null);
                graphRef.current.d3Force('link', null);
            }
        }
    }, [physicsEnabled, graphRef]);

    return (
        <ForceGraph2D
            ref={graphRef}
            graphData={data}
            nodeId="id"
            nodeRelSize={2}
            nodeCanvasObject={paintNode}
            nodePointerAreaPaint={(node: any, color, ctx) => {
                ctx.fillStyle = color;
                const bckgDimensions = [node.val, node.val];
                ctx.fillRect(node.x - bckgDimensions[0] / 2, node.y - bckgDimensions[1] / 2, bckgDimensions[0], bckgDimensions[1]);
            }}
            linkColor={() => '#333333'}
            linkWidth={0.5}
            linkDirectionalArrowLength={2}
            linkDirectionalArrowRelPos={1}
            enableNodeDrag={true}
            enableZoomInteraction={true}
            enablePanInteraction={true}
            onNodeHover={handleNodeHover as any}
            onNodeClick={onNodeClick as any}
            onNodeRightClick={onNodeRightClick as any}
            onBackgroundClick={onBackgroundClick as any}
            cooldownTicks={100}
            d3AlphaDecay={0.05}
            d3VelocityDecay={0.2}
            width={undefined} // Auto-resize to container
            height={undefined}
            backgroundColor="#0a0a0a" // Dark theme background
        />
    );
};
