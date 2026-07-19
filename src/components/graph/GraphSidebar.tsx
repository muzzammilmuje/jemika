import { useGraphStore } from '../../graph/GraphStore';
import { Filter, EyeOff, GitMerge, Layers } from 'lucide-react';

export const GraphSidebar = () => {
    const { filters, setFilters, localGraphDepth, setLocalGraphDepth } = useGraphStore();

    return (
        <div className="w-64 bg-neutral-900 border-l border-neutral-800 p-4 flex flex-col gap-6 text-sm text-neutral-300 overflow-y-auto hidden md:flex">
            <div className="flex items-center gap-2 text-neutral-100 font-semibold mb-2">
                <Filter size={18} />
                <span>Filters</span>
            </div>

            {/* Hide Orphans */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <EyeOff size={16} className="text-neutral-500" />
                    <span>Hide orphans</span>
                </div>
                <input 
                    type="checkbox" 
                    checked={filters.hideOrphans}
                    onChange={(e) => setFilters({ hideOrphans: e.target.checked })}
                    className="accent-blue-500"
                />
            </div>

            {/* Minimum Degree */}
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <GitMerge size={16} className="text-neutral-500" />
                        <span>Min connection count</span>
                    </div>
                    <span className="text-blue-400 font-medium">{filters.minDegree}</span>
                </div>
                <input 
                    type="range" 
                    min="0" 
                    max="10" 
                    value={filters.minDegree}
                    onChange={(e) => setFilters({ minDegree: parseInt(e.target.value) })}
                    className="w-full accent-blue-500"
                />
            </div>

            <div className="w-full h-px bg-neutral-800 my-2"></div>

            <div className="flex items-center gap-2 text-neutral-100 font-semibold mb-2">
                <Layers size={18} />
                <span>Local Graph Settings</span>
            </div>

            {/* Local Graph Depth */}
            <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                    <span>Depth</span>
                    <span className="text-blue-400 font-medium">{localGraphDepth}</span>
                </div>
                <input 
                    type="range" 
                    min="1" 
                    max="3" 
                    value={localGraphDepth}
                    onChange={(e) => setLocalGraphDepth(parseInt(e.target.value))}
                    className="w-full accent-blue-500"
                />
            </div>
            
            <button 
                onClick={() => setFilters({ hideOrphans: false, minDegree: 0, tags: [], searchQuery: '' })}
                className="mt-auto py-2 px-4 bg-neutral-800 hover:bg-neutral-700 text-white rounded transition"
            >
                Reset Filters
            </button>
        </div>
    );
};
