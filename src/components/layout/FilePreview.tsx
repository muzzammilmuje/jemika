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
import { markdownShortcuts } from '../../editor/MarkdownShortcuts';
import { keymap } from '@codemirror/view';
import { foldGutter, syntaxHighlighting, defaultHighlightStyle, indentOnInput, bracketMatching } from '@codemirror/language';
import { history, historyKeymap } from '@codemirror/commands';
import { EditorStatusBar } from '../editor/EditorStatusBar';

const wikiLinkService = new WikiLinkService();

export const FilePreview = () => {
    const { activeFile, openFiles, dirtyFiles, updateFileContent, saveFile, setActiveFile, closeFile, globalConfig, cursorCache, scrollCache, updateCursorState, updateScrollState, saveWorkspaceState } = useAppStore();
    
    const [content, setContent] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const editorViewRef = useRef<EditorView | null>(null);
    const isTypingRef = useRef(false);
    const saveTimerRef = useRef<number | null>(null);
    const workspaceSaveTimerRef = useRef<number | null>(null);
    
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
            base.push(keymap.of(markdownShortcuts));
        }

        // Add history and folding
        base.push(history());
        base.push(foldGutter());
        base.push(indentOnInput());
        base.push(bracketMatching());
        base.push(syntaxHighlighting(defaultHighlightStyle, { fallback: true }));
        base.push(keymap.of(historyKeymap));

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

        if (workspaceSaveTimerRef.current) window.clearTimeout(workspaceSaveTimerRef.current);
        workspaceSaveTimerRef.current = window.setTimeout(() => {
            saveWorkspaceState();
        }, 3000);
    }, [activeFile, updateFileContent, saveFile, globalConfig?.auto_save_interval, saveWorkspaceState]);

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

    useEffect(() => {
        const handleInsertText = (e: Event) => {
            const customEvent = e as CustomEvent<{ text: string }>;
            const view = editorViewRef.current;
            if (view) {
                const pos = view.state.selection.main.head;
                view.dispatch({
                    changes: { from: pos, to: pos, insert: customEvent.detail.text },
                    selection: { anchor: pos + customEvent.detail.text.length }
                });
            }
        };
        
        window.addEventListener('editor-insert-text', handleInsertText);
        return () => window.removeEventListener('editor-insert-text', handleInsertText);
    }, []);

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
            <div className="flex-1 relative overflow-auto custom-scrollbar bg-[#1e1e1e]">
                {!activeFile ? (
                    <div className="absolute inset-0 flex items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                        Select a tab
                    </div>
                ) : activeFile.is_directory ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                        <p>Cannot preview a directory</p>
                    </div>
                ) : loading ? (
                    <div className="absolute inset-0 flex items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                        <div className="w-5 h-5 border-2 border-neutral-600 border-t-blue-500 rounded-full animate-spin"></div>
                    </div>
                ) : error ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400 animate-in fade-in duration-300">
                        <AlertCircle size={48} className="mb-4 text-red-500/80" />
                        <p className="font-medium">Error loading file</p>
                        <p className="text-xs opacity-70 mt-2 font-mono bg-red-500/10 p-2 rounded max-w-lg truncate">{error}</p>
                    </div>
                ) : (
                    <div className="absolute inset-0 max-w-4xl mx-auto h-full px-6 animate-in fade-in duration-500">
                        <CodeMirror
                            value={content}
                            height="100%"
                            theme="dark"
                            extensions={extensions}
                            onChange={handleEditorChange}
                            readOnly={activeFile.is_readonly}
                            basicSetup={{
                                lineNumbers: false,
                                foldGutter: true,
                                highlightActiveLine: true,
                                highlightSelectionMatches: true,
                                autocompletion: true,
                                dropCursor: true,
                                crosshairCursor: true,
                                defaultKeymap: true,
                                allowMultipleSelections: true,
                            }}
                            onUpdate={(v) => {
                                if (v.selectionSet && activeFile) {
                                    updateCursorState(activeFile.id, v.state.selection.main.head);
                                }
                            }}
                            onCreateEditor={(view) => {
                                editorViewRef.current = view;
                                const pos = cursorCache[activeFile.id];
                                if (pos) {
                                    view.dispatch({ selection: { anchor: pos, head: pos }, scrollIntoView: true });
                                }
                                
                                const scrollPos = scrollCache[activeFile.id];
                                if (scrollPos) {
                                    // Use a slight timeout to ensure DOM is ready
                                    setTimeout(() => {
                                        view.scrollDOM.scrollTop = scrollPos;
                                    }, 10);
                                }

                                let scrollDebounce: number;
                                view.scrollDOM.addEventListener('scroll', () => {
                                    if (scrollDebounce) window.clearTimeout(scrollDebounce);
                                    scrollDebounce = window.setTimeout(() => {
                                        updateScrollState(activeFile.id, view.scrollDOM.scrollTop);
                                    }, 200);
                                });
                            }}
                        />
                    </div>
                )}
            </div>
            
            <EditorStatusBar />
        </div>
    );
};
