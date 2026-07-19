import { useAppStore } from '../../core/store/appStore';
import { Link, ArrowRight, ArrowLeft, Info, FileText } from 'lucide-react';

export const RelationsPanel = () => {
    const { activeFile, fileLinks, setActiveFile } = useAppStore();

    if (!activeFile) {
        return (
            <div className="w-full h-full bg-neutral-900 flex flex-col items-center justify-center p-4 text-neutral-500 border-l border-neutral-800">
                <Info size={32} className="opacity-50 mb-4" />
                <p className="text-sm">Select a file to view relations</p>
            </div>
        );
    }

    const hasLinks = fileLinks && (fileLinks.incoming.length > 0 || fileLinks.outgoing.length > 0);

    const handleFileClick = (path: string) => {
        // We need to find the file metadata to set it as active
        // Simplest way is to find it in the vault. If we don't have it loaded, we might need a command to fetch it.
        // For now, let's use a Tauri command since we have vault.get_metadata
        import('@tauri-apps/api/core').then(({ invoke }) => {
            invoke('vault.get_metadata', { path }).then((metadata: any) => {
                setActiveFile(metadata);
            }).catch(e => console.error("Failed to open linked file", e));
        });
    };

    return (
        <div className="w-full h-full bg-neutral-900 border-l border-neutral-800 flex flex-col overflow-hidden relative text-neutral-200">
            <div className="p-4 border-b border-neutral-800 flex flex-col gap-2 flex-shrink-0">
                <div>
                    <h2 className="text-sm font-semibold text-neutral-200">Relations</h2>
                    <p className="text-[10px] text-neutral-500 truncate mt-1" title={activeFile.path}>
                        {activeFile.filename}
                    </p>
                </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
                {!hasLinks ? (
                    <div className="flex flex-col items-center justify-center h-40 text-neutral-500">
                        <Link size={24} className="opacity-50 mb-2" />
                        <p className="text-xs">No links found</p>
                    </div>
                ) : (
                    <div className="flex flex-col gap-6">
                        {/* Outgoing Links (Links in this note) */}
                        {fileLinks.outgoing.length > 0 && (
                            <div>
                                <div className="flex items-center text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
                                    <ArrowRight size={12} className="mr-1.5" />
                                    Outgoing Links
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    {fileLinks.outgoing.map((link, i) => (
                                        <div 
                                            key={`out-${i}`}
                                            onClick={() => handleFileClick(link.path)}
                                            className="flex items-center bg-neutral-950 border border-neutral-800 hover:border-blue-500/50 p-2 rounded cursor-pointer group transition-colors"
                                        >
                                            <FileText size={14} className="text-neutral-500 mr-2 flex-shrink-0 group-hover:text-blue-400 transition-colors" />
                                            <div className="flex flex-col overflow-hidden">
                                                <span className="text-sm truncate">{link.filename}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Incoming Links (Backlinks) */}
                        {fileLinks.incoming.length > 0 && (
                            <div>
                                <div className="flex items-center text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
                                    <ArrowLeft size={12} className="mr-1.5" />
                                    Backlinks
                                </div>
                                <div className="flex flex-col gap-1.5">
                                    {fileLinks.incoming.map((link, i) => (
                                        <div 
                                            key={`in-${i}`}
                                            onClick={() => handleFileClick(link.path)}
                                            className="flex items-center bg-neutral-950 border border-neutral-800 hover:border-purple-500/50 p-2 rounded cursor-pointer group transition-colors"
                                        >
                                            <FileText size={14} className="text-neutral-500 mr-2 flex-shrink-0 group-hover:text-purple-400 transition-colors" />
                                            <div className="flex flex-col overflow-hidden">
                                                <span className="text-sm truncate">{link.filename}</span>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
