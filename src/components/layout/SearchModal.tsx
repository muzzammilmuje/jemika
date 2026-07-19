import React, { useEffect, useRef } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { useSearchStore } from '../../core/store/searchStore';
import { useShallow } from 'zustand/react/shallow';
import { FileText, File, Folder, Search, Tag, X, Clock, Loader2 } from 'lucide-react';

export const SearchModal: React.FC = () => {
    const { setActiveFile } = useAppStore();
    
    const {
        isSearchOpen, setSearchOpen,
        searchQuery, setSearchQuery,
        searchResults, searchHistory,
        isSearching, performSearch,
        selectedIndex, selectResult
    } = useSearchStore(useShallow(state => ({
        isSearchOpen: state.isSearchOpen,
        setSearchOpen: state.setSearchOpen,
        searchQuery: state.searchQuery,
        setSearchQuery: state.setSearchQuery,
        searchResults: state.searchResults,
        searchHistory: state.searchHistory,
        isSearching: state.isSearching,
        performSearch: state.performSearch,
        selectedIndex: state.selectedIndex,
        selectResult: state.selectResult
    })));
    
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const previousFocusRef = useRef<HTMLElement | null>(null);

    // Call performSearch directly since debouncing is now handled by SearchService
    useEffect(() => {
        performSearch(searchQuery);
    }, [searchQuery, performSearch]);

    useEffect(() => {
        if (isSearchOpen) {
            previousFocusRef.current = document.activeElement as HTMLElement;
            setTimeout(() => inputRef.current?.focus(), 50);
        } else if (previousFocusRef.current) {
            previousFocusRef.current.focus();
            previousFocusRef.current = null;
        }
    }, [isSearchOpen]);

    useEffect(() => {
        // Scroll selected item into view
        if (listRef.current && searchResults.length > 0) {
            const selectedElement = listRef.current.children[selectedIndex] as HTMLElement;
            if (selectedElement) {
                selectedElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }, [selectedIndex, searchResults]);

    if (!isSearchOpen) return null;

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            setSearchOpen(false);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            const maxIndex = searchQuery.trim() ? searchResults.length - 1 : searchHistory.length - 1;
            selectResult(selectedIndex < maxIndex ? selectedIndex + 1 : selectedIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectResult(selectedIndex > 0 ? selectedIndex - 1 : 0);
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (searchQuery.trim() && searchResults[selectedIndex]) {
                const file = searchResults[selectedIndex];
                if (!file.is_directory) {
                    setActiveFile(file as any); // Cast as file is compatible with FileMetadata
                    setSearchOpen(false);
                }
            } else if (!searchQuery.trim() && searchHistory[selectedIndex]) {
                setSearchQuery(searchHistory[selectedIndex].query);
            }
        }
    };

    const handleBackdropClick = (e: React.MouseEvent) => {
        if (e.target === e.currentTarget) {
            setSearchOpen(false);
        }
    };

    const getFileIcon = (file: any) => {
        if (file.is_directory) return <Folder className="w-4 h-4 text-neutral-400" />;
        if (file.extension === 'md') return <FileText className="w-4 h-4 text-blue-400" />;
        return <File className="w-4 h-4 text-neutral-400" />;
    };

    return (
        <div 
            className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] bg-black/60 backdrop-blur-sm"
            onClick={handleBackdropClick}
        >
            <div className="w-full max-w-2xl bg-[#1a1a1a] border border-[#333] rounded-xl shadow-2xl overflow-hidden flex flex-col">
                {/* Search Input */}
                <div className="flex items-center px-4 py-3 border-b border-[#333]">
                    <Search className="w-5 h-5 text-neutral-400 mr-3" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Search notes... (e.g. tag:BIM or folder:project)"
                        className="flex-1 bg-transparent border-none outline-none text-neutral-100 text-lg placeholder-neutral-500"
                    />
                    {isSearching ? (
                        <Loader2 className="w-5 h-5 text-blue-400 animate-spin mr-2" />
                    ) : null}
                    <button 
                        onClick={() => setSearchOpen(false)}
                        className="p-1 rounded-md hover:bg-white/10 text-neutral-400 hover:text-white transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Results List */}
                <div className="max-h-[60vh] overflow-y-auto" ref={listRef}>
                    {!searchQuery.trim() ? (
                        searchHistory.length > 0 ? (
                            <div className="p-2 space-y-1">
                                <div className="px-3 py-2 text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                                    Recent Searches
                                </div>
                                {searchHistory.map((history, idx) => (
                                    <div
                                        key={history.timestamp}
                                        onClick={() => setSearchQuery(history.query)}
                                        className={`flex items-center justify-between p-3 rounded-lg cursor-pointer transition-colors ${
                                            idx === selectedIndex ? 'bg-blue-600/20 border border-blue-500/30' : 'hover:bg-white/5 border border-transparent'
                                        }`}
                                    >
                                        <div className="flex items-center space-x-3 text-neutral-300">
                                            <Clock className="w-4 h-4 text-neutral-500" />
                                            <span>{history.query}</span>
                                        </div>
                                        <span className="text-xs text-neutral-500">
                                            {history.resultCount} results
                                        </span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-8 text-center text-neutral-500 flex flex-col items-center justify-center space-y-3">
                                <Search className="w-10 h-10 text-neutral-600 opacity-50" />
                                <p>Start typing to search your vault</p>
                                <div className="flex space-x-2 text-xs text-neutral-600">
                                    <span className="px-2 py-1 bg-[#222] rounded">tag:urgent</span>
                                    <span className="px-2 py-1 bg-[#222] rounded">folder:work</span>
                                </div>
                            </div>
                        )
                    ) : (
                        searchQuery.trim().length > 0 && searchResults.length === 0 && !isSearching ? (
                            <div className="p-8 text-center text-neutral-500">
                                No results found for "{searchQuery}"
                            </div>
                        ) : (
                            <div className="p-2 space-y-1">
                                {searchResults.map((file, idx) => {
                                    let parsedTags: string[] = [];
                                    try {
                                        if (file.tags) parsedTags = JSON.parse(file.tags);
                                    } catch (e) {
                                        if (file.tags) parsedTags = [file.tags];
                                    }

                                    let parsedMeta: Record<string, any> = {};
                                    try {
                                        if (file.custom_metadata) parsedMeta = JSON.parse(file.custom_metadata);
                                    } catch (e) {}

                                    return (
                                        <div
                                            key={file.id}
                                            onClick={() => {
                                                if (!file.is_directory) {
                                                    setActiveFile(file as any);
                                                    setSearchOpen(false);
                                                }
                                            }}
                                            className={`flex flex-col p-3 rounded-lg cursor-pointer transition-colors ${
                                                idx === selectedIndex ? 'bg-blue-600/20 border border-blue-500/30' : 'hover:bg-white/5 border border-transparent'
                                            }`}
                                        >
                                            <div className="flex items-center justify-between mb-1">
                                                <div className="flex items-center space-x-2 truncate">
                                                    {getFileIcon(file)}
                                                    <span className="font-medium text-neutral-100 truncate">
                                                        {file.filename}
                                                    </span>
                                                </div>
                                                <span className="text-xs text-neutral-500 font-mono flex-shrink-0 ml-2">
                                                    {file.path}
                                                </span>
                                            </div>
                                            
                                            {/* Snippet from FTS5 */}
                                            {file.snippet && (
                                                <div 
                                                    className="text-sm text-neutral-400 mb-2 line-clamp-2"
                                                    dangerouslySetInnerHTML={{ 
                                                        __html: file.snippet.replace(/<b>/g, '<span class="text-blue-400 font-medium bg-blue-500/10 px-0.5 rounded">').replace(/<\/b>/g, '</span>')
                                                    }}
                                                />
                                            )}

                                            {/* Tags and Meta display */}
                                            {(parsedTags.length > 0 || Object.keys(parsedMeta).length > 0) && (
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {parsedTags.map((tag, tIdx) => (
                                                        <span key={tIdx} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-neutral-800 text-neutral-300 border border-neutral-700">
                                                            <Tag className="w-3 h-3 mr-1 text-neutral-500" />
                                                            {tag}
                                                        </span>
                                                    ))}
                                                    {Object.entries(parsedMeta).map(([key, val], mIdx) => (
                                                        <span key={`m-${mIdx}`} className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-[#1a1a1a] text-neutral-400 border border-[#333]">
                                                            <span className="text-neutral-500 mr-1">{key}:</span>{String(val)}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    )}
                </div>

                {/* Footer hints */}
                <div className="flex items-center justify-between px-4 py-2 bg-[#151515] border-t border-[#333] text-xs text-neutral-500">
                    <div className="flex items-center space-x-4">
                        <span><kbd className="px-1.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 mx-1 text-neutral-300">↑</kbd><kbd className="px-1.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 mx-1 text-neutral-300">↓</kbd> to navigate</span>
                        <span><kbd className="px-1.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 mx-1 text-neutral-300">Enter</kbd> to open</span>
                    </div>
                    <div className="flex items-center space-x-4">
                        {searchQuery.trim().length > 0 && searchResults.length > 0 && (
                            <span className="text-neutral-400">{searchResults.length} results</span>
                        )}
                        <span><kbd className="px-1.5 py-0.5 rounded bg-neutral-800 border border-neutral-700 mx-1 text-neutral-300">Esc</kbd> to close</span>
                    </div>
                </div>
            </div>
        </div>
    );
};
