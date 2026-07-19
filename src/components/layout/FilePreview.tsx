import { useAppStore } from '../../core/store/appStore';
import { FileQuestion, AlertCircle, X } from 'lucide-react';
import { EditorStatusBar } from '../editor/EditorStatusBar';
import { fileViewerRegistry } from '../../plugins/FileViewerRegistry';

export const FilePreview = () => {
    const { activeFile, openFiles, dirtyFiles, setActiveFile, closeFile } = useAppStore();

    if (openFiles.length === 0) {
        return (
            <div className="w-full h-full bg-[#111111] flex flex-col items-center justify-center text-neutral-500 animate-in fade-in duration-500">
                <div className="p-4 rounded-full bg-neutral-800/50 mb-4 transition-transform hover:scale-105 hover:bg-neutral-800 duration-300 cursor-default">
                    <FileQuestion size={48} className="opacity-50 text-neutral-400 transition-colors duration-300 hover:text-blue-400 hover:opacity-100" />
                </div>
                <p className="text-sm font-medium text-neutral-300">No file is open</p>
                <p className="text-xs text-neutral-500 mt-2 max-w-sm text-center">
                    Select a note from the sidebar, or press <kbd className="px-1.5 py-0.5 mx-0.5 bg-neutral-800 rounded border border-neutral-700 text-neutral-400">Ctrl/Cmd + P</kbd> to quick open.
                </p>
            </div>
        );
    }

    const renderActiveFile = () => {
        if (!activeFile) {
            return (
                <div className="absolute inset-0 flex items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                    Select a tab
                </div>
            );
        }

        if (activeFile.is_directory) {
            return (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                    <p>Cannot preview a directory</p>
                </div>
            );
        }

        // We try to get mime type, fallback to extension if null
        const ViewerComponent = activeFile.mime_type 
            ? fileViewerRegistry.getViewerForMimeType(activeFile.mime_type)
            : fileViewerRegistry.getViewerForExtension(activeFile.extension);

        if (!ViewerComponent) {
            return (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                    <AlertCircle size={48} className="mb-4 text-neutral-500/80" />
                    <p className="font-medium">Unsupported File Format</p>
                    <p className="text-xs opacity-70 mt-2 bg-neutral-800/50 p-2 rounded max-w-lg text-center">
                        No viewer registered for {activeFile.mime_type || `.${activeFile.extension}`}.
                    </p>
                </div>
            );
        }

        return <ViewerComponent file={activeFile} isActive={true} />;
    };

    return (
        <div className="w-full h-full bg-[#1e1e1e] flex flex-col">
            {/* Custom Tab Bar */}
            <div className="flex bg-[#111111] overflow-x-auto custom-scrollbar no-wrap">
                {openFiles.map(file => {
                    const isDirty = dirtyFiles[file.id] !== undefined;
                    const isActive = activeFile?.id === file.id;
                    return (
                        <div 
                            key={file.id} 
                            className={`flex items-center min-w-32 max-w-48 border-r border-neutral-800 px-3 py-2 cursor-pointer text-sm
                                ${isActive ? 'bg-[#1e1e1e] text-blue-400' : 'bg-neutral-900 text-neutral-400 hover:bg-[#1a1a1a]'}
                            `}
                            onClick={() => setActiveFile(file)}
                        >
                            <span className="truncate flex-1 font-medium select-none">
                                {file.filename}
                            </span>
                            <span className="ml-1 w-2 flex-shrink-0 text-blue-500 font-bold leading-none">
                                {isDirty ? '*' : ''}
                            </span>
                            <div 
                                className="ml-2 p-0.5 rounded-sm hover:bg-neutral-700 opacity-60 hover:opacity-100"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    closeFile(file.id);
                                }}
                            >
                                <X size={14} />
                            </div>
                        </div>
                    )
                })}
            </div>

            {/* Viewer Area */}
            <div className="flex-1 relative overflow-auto custom-scrollbar bg-[#1e1e1e]">
                {renderActiveFile()}
            </div>
            
            <EditorStatusBar />
        </div>
    );
};
