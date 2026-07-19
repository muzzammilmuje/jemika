import { useEffect, useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FileMetadata } from "../../core/store/appStore";
import { Search, FileText } from "lucide-react";
import { useAppStore } from "../../core/store/appStore";

export const QuickOpenModal = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<FileMetadata[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const debounceTimer = useRef<number | null>(null);

    const { setActiveFile } = useAppStore();

    useEffect(() => {
        const handleOpen = () => {
            setIsOpen(true);
            setQuery("");
            setResults([]);
            setSelectedIndex(0);
            setTimeout(() => inputRef.current?.focus(), 10);
            fetchResults(""); // Initial fetch of recent files
        };
        
        window.addEventListener('open-quick-open', handleOpen);
        return () => window.removeEventListener('open-quick-open', handleOpen);
    }, []);

    const fetchResults = async (text: string) => {
        try {
            const data = await invoke<FileMetadata[]>('vault.search', {
                query: {
                    text: text || null,
                    pagination: { limit: 100, offset: 0 }
                }
            });
            
            let files = data.filter(f => !f.is_directory);
            
            // Custom Ranking Logic
            if (text) {
                const queryLower = text.toLowerCase();
                files.sort((a, b) => {
                    const aName = a.filename.toLowerCase();
                    const bName = b.filename.toLowerCase();
                    
                    // 1. Exact match
                    if (aName === queryLower && bName !== queryLower) return -1;
                    if (bName === queryLower && aName !== queryLower) return 1;
                    
                    // 2. Prefix match
                    const aPrefix = aName.startsWith(queryLower);
                    const bPrefix = bName.startsWith(queryLower);
                    if (aPrefix && !bPrefix) return -1;
                    if (bPrefix && !aPrefix) return 1;
                    
                    // 3. Exact word match in filename
                    const aWord = aName.includes(` ${queryLower} `) || aName.startsWith(`${queryLower} `) || aName.endsWith(` ${queryLower}`);
                    const bWord = bName.includes(` ${queryLower} `) || bName.startsWith(`${queryLower} `) || bName.endsWith(` ${queryLower}`);
                    if (aWord && !bWord) return -1;
                    if (bWord && !aWord) return 1;
                    
                    // Fallback to FTS ranking (which is the original order from backend)
                    return 0;
                });
            }
            
            setResults(files.slice(0, 20)); // Keep top 20 after re-ranking
            setSelectedIndex(0);
        } catch (e) {
            console.error("Search failed:", e);
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        if (debounceTimer.current) window.clearTimeout(debounceTimer.current);
        
        debounceTimer.current = window.setTimeout(() => {
            fetchResults(query);
        }, 150);
        
    }, [query, isOpen]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isOpen) return;
            if (e.key === "Escape") {
                setIsOpen(false);
            } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex(i => Math.min(i + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex(i => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
                e.preventDefault();
                const file = results[selectedIndex];
                if (file) {
                    setActiveFile(file);
                    setIsOpen(false);
                }
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    });

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-[15vh]">
            <div 
                className="bg-[#1e1e1e] border border-neutral-800 w-full max-w-xl rounded-xl shadow-2xl flex flex-col overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center px-4 py-3 border-b border-neutral-800">
                    <Search size={18} className="text-neutral-500 mr-3" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Search notes by name..."
                        className="bg-transparent border-none outline-none text-neutral-200 flex-1 placeholder:text-neutral-600"
                    />
                </div>
                
                <div className="max-h-[60vh] overflow-y-auto custom-scrollbar p-2">
                    {results.length === 0 ? (
                        <div className="p-4 text-center text-neutral-500 text-sm">No notes found.</div>
                    ) : (
                        results.map((file, i) => (
                            <div
                                key={file.id}
                                className={`flex items-center px-3 py-2.5 rounded-lg cursor-pointer text-sm transition-colors ${i === selectedIndex ? 'bg-blue-600 text-white' : 'text-neutral-300 hover:bg-neutral-800'}`}
                                onClick={() => {
                                    setActiveFile(file);
                                    setIsOpen(false);
                                }}
                                onMouseEnter={() => setSelectedIndex(i)}
                            >
                                <FileText size={16} className={`mr-3 ${i === selectedIndex ? 'text-white' : 'text-neutral-500'}`} />
                                <div className="flex-1 overflow-hidden">
                                    <div className="truncate">{file.filename}</div>
                                    <div className={`text-xs truncate ${i === selectedIndex ? 'text-blue-200' : 'text-neutral-500'}`}>
                                        {file.path}
                                    </div>
                                </div>
                            </div>
                        ))
                    )}
                </div>
                
                <div className="px-4 py-2 border-t border-neutral-800 text-xs text-neutral-500 bg-[#151515] flex justify-between">
                    <span>↑↓ to navigate</span>
                    <span>↵ to open</span>
                    <span>esc to close</span>
                </div>
            </div>
            <div className="absolute inset-0 -z-10" onClick={() => setIsOpen(false)}></div>
        </div>
    );
};
