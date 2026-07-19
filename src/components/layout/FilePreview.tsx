import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { invoke } from '@tauri-apps/api/core';
import { FileQuestion, AlertCircle, X } from 'lucide-react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView } from '@codemirror/view';
import { WikiLinkService } from '../../services/WikiLinkService';
import { wikiLinkExtensions } from '../../editor/WikiLinkExtensions';

const wikiLinkService = new WikiLinkService();

export const FilePreview = () => {
    const { activeFile, openFiles, dirtyFiles, updateFileContent, saveFile, setActiveFile, closeFile, globalConfig } = useAppStore();
    
    const [content, setContent] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const isTypingRef = useRef(false);
    const saveTimerRef = useRef<number | null>(null);
    const cursorCache = useRef<Record<string, number>>({});
    
    // Extensions memoization
    const extensions = useMemo(() => {
        if (!activeFile) return [];
        
        const base = [
            EditorView.lineWrapping,
            EditorView.theme({
                "&": {
                    backgroundColor: "#1e1e1e",
                    color: "#d4d4d4",
                    fontSize: "14px",
                    fontFamily: "'Inter', 'Consolas', monospace"
                },
                ".cm-content": {
                    padding: "16px 0",
                    caretColor: "#fff"
                },
                "&.cm-focused .cm-cursor": {
                    borderLeftColor: "#fff"
                },
                "&.cm-focused .cm-selectionBackground, ::selection": {
                    backgroundColor: "#3a3d41"
                },
                ".cm-gutters": {
                    backgroundColor: "#1e1e1e",
                    color: "#858585",
                    border: "none"
                }
            }, { dark: true })
        ];

        if (activeFile.extension === 'md') {
            base.push(markdown({ base: markdownLanguage, codeLanguages: languages }));
            base.push(...wikiLinkExtensions(wikiLinkService, activeFile.path));
        }

        return base;
    }, [activeFile?.path, activeFile?.extension]);

    useEffect(() => {
        if (!activeFile || activeFile.is_directory) return;

        let isMounted = true;
        setLoading(true);
        setError(null);

        if (dirtyFiles[activeFile.id] !== undefined) {
            setContent(dirtyFiles[activeFile.id]);
            setLoading(false);
            return;
        }

        invoke<number[]>('vault.get_file', { path: activeFile.path })
            .then(bytes => {
                if (!isMounted) return;
                const text = new TextDecoder().decode(new Uint8Array(bytes));
                setContent(text);
                setLoading(false);
            })
            .catch(err => {
                if (!isMounted) return;
                console.error(err);
                setError(err.toString());
                setLoading(false);
            });

        return () => { isMounted = false; };
    }, [activeFile]);

    const handleEditorChange = useCallback((value: string) => {
        if (!activeFile) return;
        isTypingRef.current = true;
        
        setContent(value);
        updateFileContent(activeFile.id, value);

        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        const interval = globalConfig?.auto_save_interval || 1000;
        
        saveTimerRef.current = window.setTimeout(() => {
            saveFile(activeFile.id, activeFile.path, value);
            isTypingRef.current = false;
        }, interval);
    }, [activeFile, updateFileContent, saveFile, globalConfig?.auto_save_interval]);

    const handleManualSave = useCallback(() => {
        if (activeFile && dirtyFiles[activeFile.id] !== undefined) {
            if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
            saveFile(activeFile.id, activeFile.path, dirtyFiles[activeFile.id]);
            isTypingRef.current = false;
        }
    }, [activeFile, dirtyFiles, saveFile]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                handleManualSave();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleManualSave]);

    if (openFiles.length === 0) {
        return (
            <div className="w-full h-full bg-[#111111] flex flex-col items-center justify-center text-neutral-500">
                <div className="p-4 rounded-full bg-white/5 mb-4">
                    <FileQuestion size={48} className="opacity-50 text-neutral-400" />
                </div>
                <p className="text-sm font-medium text-neutral-400">No file open</p>
                <p className="text-xs text-neutral-500 mt-1">Select a file from the explorer or create a new one to start writing.</p>
            </div>
        );
    }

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

            {/* Editor Area */}
            <div className="flex-1 relative overflow-auto custom-scrollbar">
                {!activeFile ? (
                    <div className="absolute inset-0 flex items-center justify-center text-neutral-500">
                        Select a tab
                    </div>
                ) : activeFile.is_directory ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500">
                        <p>Cannot preview a directory</p>
                    </div>
                ) : loading ? (
                    <div className="absolute inset-0 flex items-center justify-center text-neutral-500">
                        Loading...
                    </div>
                ) : error ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400">
                        <AlertCircle size={48} className="mb-4" />
                        <p>Error loading file:</p>
                        <p className="text-sm opacity-80 mt-2 font-mono">{error}</p>
                    </div>
                ) : (
                    <div className="absolute inset-0 max-w-4xl mx-auto h-full px-6">
                        <CodeMirror
                            value={content}
                            height="100%"
                            theme="dark"
                            extensions={extensions}
                            onChange={handleEditorChange}
                            readOnly={activeFile.is_readonly}
                            basicSetup={{
                                lineNumbers: false,
                                foldGutter: false,
                                highlightActiveLine: false,
                                highlightSelectionMatches: true,
                                autocompletion: true,
                                dropCursor: true,
                                crosshairCursor: true,
                                defaultKeymap: true,
                            }}
                            onUpdate={(v) => {
                                if (v.selectionSet && activeFile) {
                                    cursorCache.current[activeFile.id] = v.state.selection.main.head;
                                }
                            }}
                            onCreateEditor={(view) => {
                                const pos = cursorCache.current[activeFile.id];
                                if (pos) {
                                    view.dispatch({ selection: { anchor: pos, head: pos }, scrollIntoView: true });
                                }
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};
