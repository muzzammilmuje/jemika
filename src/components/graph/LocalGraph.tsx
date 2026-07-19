import { useEffect, useState, useRef, useMemo } from 'react';
import { GraphCanvas } from './GraphCanvas';
import { GraphService } from '../../graph/GraphService';
import { GraphData } from '../../graph/types';
import { useGraphStore } from '../../graph/GraphStore';
import { applyGraphFilters } from '../../graph/GraphFilters';
import { useAppStore } from '../../core/store/appStore';

export const LocalGraph = () => {
    const { activeFile } = useAppStore();
    const { localGraphDepth, filters } = useGraphStore();
    const [graphData, setGraphData] = useState<GraphData>({ nodes: [], links: [] });
    const fgRef = useRef<any>(null);

    useEffect(() => {
        if (!activeFile) return;

        const loadData = async () => {
            const data = await GraphService.loadNeighborhood(activeFile.path, localGraphDepth);
            setGraphData(data);
        };

        loadData();

        // Subscribe to global graph updates
        const unsubscribe = GraphService.subscribe(() => {
            loadData();
        });

        return () => unsubscribe();
    }, [activeFile, localGraphDepth]);

    const filteredData = useMemo(() => {
        return applyGraphFilters(graphData, filters);
    }, [graphData, filters]);

    if (!activeFile) {
        return <div className="flex items-center justify-center h-full text-neutral-500">No active file to show Local Graph</div>;
    }

    return (
        <div className="w-full h-full relative overflow-hidden bg-[#0a0a0a]">
            <GraphCanvas
                data={filteredData}
                fgRef={fgRef}
                onNodeClick={(node) => {
                    useAppStore.getState().selectNode(node.id, false);
                }}
                onNodeDoubleClick={() => {
                    if (fgRef.current) fgRef.current.zoomToFit(400, 20);
                }}
            />
        </div>
    );
};
