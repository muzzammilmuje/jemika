import { Search, FileText } from 'lucide-react';
import { useSearchStore } from '../../core/store/searchStore';
import { useAppStore } from '../../core/store/appStore';

export const SearchPanel = () => {
    const { searchQuery, searchResults, performSearch, clearSearch, setSearchQuery } = useSearchStore();
    const { setActiveFile } = useAppStore();

    return (
        <div className="w-full h-full flex flex-col">
            <div className="p-4 border-b border-neutral-800">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" size={16} />
                    <input 
                        type="text" 
                        placeholder="Search workspace..."
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            if (e.target.value.length > 0) {
                                performSearch(e.target.value);
                            } else {
                                clearSearch();
                            }
                        }}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-md py-1.5 pl-9 pr-3 text-sm text-neutral-200 focus:outline-none focus:border-neutral-700"
                    />
                </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-2">
                <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-2 mt-2">Search Results</div>
                {searchQuery ? (
                    searchResults.length === 0 ? (
                        <div className="text-neutral-500 text-sm px-2 italic">No matches found.</div>
                    ) : (
                        searchResults.map(result => (
                            <div 
                                key={result.id}
                                onClick={() => setActiveFile(result)}
                                className="flex items-center hover:bg-neutral-800 py-1.5 px-2 cursor-pointer text-sm text-neutral-300 rounded"
                            >
                                <FileText size={14} className="mr-2 text-neutral-500 flex-shrink-0" />
                                <div className="flex flex-col overflow-hidden">
                                    <span className="truncate">{result.filename}</span>
                                    <span className="text-[10px] text-neutral-500 truncate">{result.path}</span>
                                </div>
                            </div>
                        ))
                    )
                ) : (
                    <div className="text-neutral-500 text-sm px-2 italic">Type to start searching...</div>
                )}
            </div>
        </div>
    );
};
