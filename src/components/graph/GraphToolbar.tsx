import { useGraphStore } from '../../graph/GraphStore';
import { ZoomIn, ZoomOut, Maximize, RefreshCcw, Search, Type, Activity } from 'lucide-react';

interface GraphToolbarProps {
    onZoomIn: () => void;
    onZoomOut: () => void;
    onFitView: () => void;
    onResetCamera: () => void;
}

export const GraphToolbar = ({ onZoomIn, onZoomOut, onFitView, onResetCamera }: GraphToolbarProps) => {
    const { 
        physicsEnabled, setPhysicsEnabled, 
        labelsEnabled, setLabelsEnabled,
        filters, setFilters
    } = useGraphStore();

    return (
        <div className="absolute top-4 left-4 flex flex-col gap-2 z-10">
            {/* Search Bar */}
            <div className="flex items-center bg-neutral-900 border border-neutral-700 rounded-md p-1 shadow-lg">
                <Search size={16} className="text-neutral-400 mx-2" />
                <input 
                    type="text" 
                    placeholder="Search graph..." 
                    className="bg-transparent border-none text-sm text-neutral-200 focus:outline-none w-48"
                    value={filters.searchQuery}
                    onChange={(e) => setFilters({ searchQuery: e.target.value })}
                />
            </div>

            {/* Controls */}
            <div className="flex items-center gap-1 bg-neutral-900 border border-neutral-700 rounded-md p-1 shadow-lg">
                <button 
                    onClick={onZoomIn} 
                    className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition"
                    title="Zoom In"
                >
                    <ZoomIn size={18} />
                </button>
                <button 
                    onClick={onZoomOut} 
                    className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition"
                    title="Zoom Out"
                >
                    <ZoomOut size={18} />
                </button>
                <button 
                    onClick={onFitView} 
                    className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition"
                    title="Fit to View"
                >
                    <Maximize size={18} />
                </button>
                <div className="w-px h-5 bg-neutral-700 mx-1"></div>
                <button 
                    onClick={onResetCamera} 
                    className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded transition"
                    title="Reset Camera"
                >
                    <RefreshCcw size={18} />
                </button>
                <div className="w-px h-5 bg-neutral-700 mx-1"></div>
                <button 
                    onClick={() => setPhysicsEnabled(!physicsEnabled)} 
                    className={`p-1.5 hover:bg-neutral-800 rounded transition flex items-center gap-1 ${physicsEnabled ? 'text-blue-400' : 'text-neutral-400'}`}
                    title="Toggle Physics"
                >
                    <Activity size={18} />
                </button>
                <button 
                    onClick={() => setLabelsEnabled(!labelsEnabled)} 
                    className={`p-1.5 hover:bg-neutral-800 rounded transition flex items-center gap-1 ${labelsEnabled ? 'text-blue-400' : 'text-neutral-400'}`}
                    title="Toggle Labels"
                >
                    <Type size={18} />
                </button>
            </div>
        </div>
    );
};
