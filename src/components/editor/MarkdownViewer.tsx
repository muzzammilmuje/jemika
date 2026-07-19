import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { EditorView } from '@codemirror/view';
import { keymap } from '@codemirror/view';
import { foldGutter, syntaxHighlighting, defaultHighlightStyle, indentOnInput, bracketMatching } from '@codemirror/language';
import { history, historyKeymap } from '@codemirror/commands';
import { AlertCircle } from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';

import { useAppStore } from '../../core/store/appStore';
import { WikiLinkService } from '../../services/WikiLinkService';
import { wikiLinkExtensions } from '../../editor/WikiLinkExtensions';
import { markdownShortcuts } from '../../editor/MarkdownShortcuts';
import { ViewerProps } from '../../plugins/FileViewerRegistry';

const wikiLinkService = new WikiLinkService();

export const MarkdownViewer: React.FC<ViewerProps> = ({ file, isActive }) => {
    const { dirtyFiles, updateFileContent, saveFile, globalConfig, cursorCache, scrollCache, updateCursorState, updateScrollState, saveWorkspaceState } = useAppStore();
    
    const [content, setContent] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const editorViewRef = useRef<EditorView | null>(null);
    const isTypingRef = useRef(false);
    const saveTimerRef = useRef<number | null>(null);
    const workspaceSaveTimerRef = useRef<number | null>(null);
    
    const extensions = useMemo(() => {
        if (!file) return [];
        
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

        if (file.extension === 'md' || file.extension === 'txt') {
            base.push(markdown({ base: markdownLanguage, codeLanguages: languages }));
            base.push(...wikiLinkExtensions(wikiLinkService, file.path));
            base.push(keymap.of(markdownShortcuts));
        }

        base.push(history());
        base.push(foldGutter());
        base.push(indentOnInput());
        base.push(bracketMatching());
        base.push(syntaxHighlighting(defaultHighlightStyle, { fallback: true }));
        base.push(keymap.of(historyKeymap));

        return base;
    }, [file?.path, file?.extension]);

    useEffect(() => {
        if (!file || file.is_directory) return;

        let isMounted = true;
        setLoading(true);
        setError(null);

        if (dirtyFiles[file.id] !== undefined) {
            setContent(dirtyFiles[file.id]);
            setLoading(false);
            return;
        }

        invoke<number[]>('vault.get_file', { path: file.path })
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
    }, [file, dirtyFiles]);

    const handleEditorChange = useCallback((value: string) => {
        if (!file) return;
        isTypingRef.current = true;
        
        setContent(value);
        updateFileContent(file.id, value);

        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        const interval = globalConfig?.auto_save_interval || 1000;
        
        saveTimerRef.current = window.setTimeout(() => {
            saveFile(file.id, file.path, value);
            isTypingRef.current = false;
        }, interval);

        if (workspaceSaveTimerRef.current) window.clearTimeout(workspaceSaveTimerRef.current);
        workspaceSaveTimerRef.current = window.setTimeout(() => {
            saveWorkspaceState();
        }, 3000);
    }, [file, updateFileContent, saveFile, globalConfig?.auto_save_interval, saveWorkspaceState]);

    const handleManualSave = useCallback(() => {
        if (file && dirtyFiles[file.id] !== undefined) {
            if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
            saveFile(file.id, file.path, dirtyFiles[file.id]);
            isTypingRef.current = false;
        }
    }, [file, dirtyFiles, saveFile]);

    useEffect(() => {
        if (!isActive) return;
        
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                handleManualSave();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isActive, handleManualSave]);

    useEffect(() => {
        if (!isActive) return;
        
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
    }, [isActive]);

    if (loading) {
        return (
            <div className="absolute inset-0 flex items-center justify-center text-neutral-500 animate-in fade-in duration-300">
                <div className="w-5 h-5 border-2 border-neutral-600 border-t-blue-500 rounded-full animate-spin"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400 animate-in fade-in duration-300">
                <AlertCircle size={48} className="mb-4 text-red-500/80" />
                <p className="font-medium">Error loading file</p>
                <p className="text-xs opacity-70 mt-2 font-mono bg-red-500/10 p-2 rounded max-w-lg truncate">{error}</p>
            </div>
        );
    }

    return (
        <div className="absolute inset-0 max-w-4xl mx-auto h-full px-6 animate-in fade-in duration-500">
            <CodeMirror
                value={content}
                height="100%"
                theme="dark"
                extensions={extensions}
                onChange={handleEditorChange}
                readOnly={file.is_readonly}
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
                    if (v.selectionSet && file) {
                        updateCursorState(file.id, v.state.selection.main.head);
                    }
                }}
                onCreateEditor={(view) => {
                    editorViewRef.current = view;
                    const pos = cursorCache[file.id];
                    if (pos) {
                        view.dispatch({ selection: { anchor: pos, head: pos }, scrollIntoView: true });
                    }
                    
                    const scrollPos = scrollCache[file.id];
                    if (scrollPos) {
                        setTimeout(() => {
                            view.scrollDOM.scrollTop = scrollPos;
                        }, 10);
                    }

                    let scrollDebounce: number;
                    view.scrollDOM.addEventListener('scroll', () => {
                        if (scrollDebounce) window.clearTimeout(scrollDebounce);
                        scrollDebounce = window.setTimeout(() => {
                            updateScrollState(file.id, view.scrollDOM.scrollTop);
                        }, 200);
                    });
                }}
            />
        </div>
    );
};
