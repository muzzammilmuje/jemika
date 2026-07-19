import { useAppStore } from '../../core/store/appStore';
import { Link, ArrowRight, ArrowLeft, Info, FileText } from 'lucide-react';
import { LocalGraph } from '../graph/LocalGraph';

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

    const handleFileClick = (path: string, is_broken: boolean) => {
        if (is_broken) {
            const targetWithExt = path.endsWith('.md') ? path : `${path}.md`;
            let parent = "";
            let name = targetWithExt;
            if (targetWithExt.includes('/')) {
                const parts = targetWithExt.split('/');
                name = parts.pop()!;
                parent = parts.join('/');
            }
            useAppStore.getState().createNode(parent, name, false);
            return;
        }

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

            <div className="h-64 border-b border-neutral-800 flex-shrink-0 relative">
                <LocalGraph />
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
                                            onClick={() => handleFileClick(link.path, link.is_broken)}
                                            className={`flex items-center bg-neutral-950 border p-2 rounded cursor-pointer group transition-colors ${
                                                link.is_broken 
                                                ? 'border-red-900/30 hover:border-red-500/50' 
                                                : 'border-neutral-800 hover:border-blue-500/50'
                                            }`}
                                        >
                                            <FileText size={14} className={`mr-2 flex-shrink-0 transition-colors ${
                                                link.is_broken ? 'text-red-500/50 group-hover:text-red-400' : 'text-neutral-500 group-hover:text-blue-400'
                                            }`} />
                                            <div className="flex flex-col overflow-hidden">
                                                <span className={`text-sm truncate ${link.is_broken ? 'text-neutral-400 italic' : ''}`}>
                                                    {link.filename} {link.is_broken ? '(Missing)' : ''}
                                                </span>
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
                                            onClick={() => handleFileClick(link.path, link.is_broken)}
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
