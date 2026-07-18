import { useState } from 'react';
import { useAppStore, FileNode } from '../../core/store/appStore';
import { Search, Folder, FileText, ChevronRight, ChevronDown } from 'lucide-react';

const FileTreeNode = ({ node, level = 0 }: { node: FileNode, level?: number }) => {
    const [expanded, setExpanded] = useState(false);

    const isDir = node.type === 'directory';

    return (
        <div>
            <div 
                className="flex items-center hover:bg-neutral-800 py-1 px-2 cursor-pointer text-sm text-neutral-300"
                style={{ paddingLeft: `${level * 12 + 8}px` }}
                onClick={() => {
                    if (isDir) {
                        setExpanded(!expanded);
                    } else {
                        // In a real app we'd fetch or pass the full metadata ID here.
                    }
                }}
            >
                <span className="mr-1 w-4 h-4 flex items-center justify-center text-neutral-500">
                    {isDir ? (
                        expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />
                    ) : null}
                </span>
                <span className="mr-2 text-neutral-500">
                    {isDir ? <Folder size={14} /> : <FileText size={14} />}
                </span>
                <span className="truncate">{node.name}</span>
            </div>
            {isDir && expanded && node.children && (
                <div>
                    {node.children.map((child, i) => (
                        <FileTreeNode key={`${child.name}-${i}`} node={child} level={level + 1} />
                    ))}
                </div>
            )}
        </div>
    );
};

export const Sidebar = () => {
    const { files, searchResults, searchQuery, search, setActiveFile } = useAppStore();

    return (
        <div className="w-full h-full bg-neutral-900 border-r border-neutral-800 flex flex-col">
            <div className="p-4 border-b border-neutral-800">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500" size={16} />
                    <input 
                        type="text" 
                        placeholder="Search workspace..."
                        value={searchQuery}
                        onChange={(e) => {
                            useAppStore.setState({ searchQuery: e.target.value });
                            if (e.target.value.length > 0) {
                                search(e.target.value);
                            } else {
                                useAppStore.setState({ searchResults: [] });
                            }
                        }}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded-md py-1.5 pl-9 pr-3 text-sm text-neutral-200 focus:outline-none focus:border-neutral-700"
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto">
                {searchQuery ? (
                    <div className="p-2">
                        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-2 mt-2">Search Results</div>
                        {searchResults.length === 0 ? (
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
                        )}
                    </div>
                ) : (
                    <div className="p-2">
                        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2 px-2 mt-2">Vault Explorer</div>
                        {files.map((file, i) => (
                            <FileTreeNode key={`${file.name}-${i}`} node={file} />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
