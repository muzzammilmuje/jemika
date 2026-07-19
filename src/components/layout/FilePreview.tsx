import { useEffect, useState, useRef, useCallback } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { invoke } from '@tauri-apps/api/core';
import Editor from '@monaco-editor/react';
import { FileQuestion, AlertCircle, X } from 'lucide-react';

export const FilePreview = () => {
    const { activeFile, openFiles, dirtyFiles, updateFileContent, saveFile, setActiveFile, closeFile, globalConfig } = useAppStore();
    
    const [content, setContent] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // To prevent infinite loop between editor onChange and state updates
    const isTypingRef = useRef(false);
    const saveTimerRef = useRef<number | null>(null);
    
    // Editor refs for monaco decorations
    const editorRef = useRef<any>(null);
    const monacoRef = useRef<any>(null);
    const decorationsCollectionRef = useRef<any>(null);
    const mouseDownDisposableRef = useRef<any>(null);
    const filesRef = useRef(useAppStore.getState().files);
    
    // Keep files up to date in ref for callbacks
    const files = useAppStore(state => state.files);
    useEffect(() => {
        filesRef.current = files;
    }, [files]);

    const updateDecorations = useCallback(() => {
        if (!editorRef.current || !monacoRef.current || activeFile?.extension !== 'md') return;
        const model = editorRef.current.getModel();
        if (!model) return;

        const text = model.getValue();
        const regex = /\[\[([^\[\]]+)\]\]/g;
        let match;
        const newDecorations = [];
        
        const findNode = (nodes: any[], targetName: string): any => {
            for (const n of nodes) {
                if (n.type !== 'directory' && (n.name === targetName || n.path.endsWith(`/${targetName}`) || n.path.endsWith(`\\${targetName}`))) return n;
                if (n.children) {
                    const found = findNode(n.children, targetName);
                    if (found) return found;
                }
            }
            return null;
        };

        while ((match = regex.exec(text)) !== null) {
            const rawContent = match[1];
            const linkTarget = rawContent.split('|')[0];
            const targetWithExt = linkTarget.endsWith('.md') ? linkTarget : `${linkTarget}.md`;
            
            // Check if file exists in our vault
            const exists = !!findNode(filesRef.current, targetWithExt);
            
            const startPos = model.getPositionAt(match.index);
            const endPos = model.getPositionAt(match.index + match[0].length);
            
            newDecorations.push({
                range: new monacoRef.current.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column),
                options: {
                    inlineClassName: exists ? 'wikilink-resolved' : 'wikilink-unresolved',
                    hoverMessage: { value: exists ? `Go to ${linkTarget}` : `Create ${linkTarget}` }
                }
            });
        }
        
        if (decorationsCollectionRef.current) {
            decorationsCollectionRef.current.set(newDecorations);
        } else {
            decorationsCollectionRef.current = editorRef.current.createDecorationsCollection(newDecorations);
        }
    }, [activeFile]);

    useEffect(() => {
        updateDecorations();
    }, [content, files, updateDecorations]);
    
    // Cursor position caching per file
    const cursorCache = useRef<Record<string, any>>({});

    useEffect(() => {
        if (!activeFile || activeFile.is_directory) return;

        let isMounted = true;
        setLoading(true);
        setError(null);

        // If it's already in dirtyFiles, use that content to prevent flicker and data loss on tab switch
        if (dirtyFiles[activeFile.id] !== undefined) {
            setContent(dirtyFiles[activeFile.id]);
            setLoading(false);
            return;
        }

        // Fetch file content from backend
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
    }, [activeFile]); // Notice we don't depend on dirtyFiles to avoid re-fetching on every type

    const handleEditorChange = (value: string | undefined) => {
        if (value === undefined || !activeFile) return;
        isTypingRef.current = true;
        
        setContent(value);
        updateFileContent(activeFile.id, value);

        // Auto-save logic
        if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
        const interval = globalConfig?.auto_save_interval || 1000;
        
        saveTimerRef.current = window.setTimeout(() => {
            saveFile(activeFile.id, activeFile.path, value);
            isTypingRef.current = false;
        }, interval);
    };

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
            <div className="flex-1 relative">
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
                    <div className="absolute inset-0">
                        <Editor
                            height="100%"
                            language={activeFile.extension === 'md' ? 'markdown' 
                                      : activeFile.extension === 'json' ? 'json'
                                      : (activeFile.extension === 'ts' || activeFile.extension === 'tsx') ? 'typescript'
                                      : 'plaintext'}
                            theme="vs-dark"
                            value={content}
                            onChange={handleEditorChange}
                            onMount={(editor, monaco) => {
                                editorRef.current = editor;
                                monacoRef.current = monaco;
                                
                                // Restore cursor position if cached
                                const cachedPos = cursorCache.current[activeFile.id];
                                if (cachedPos) {
                                    editor.setPosition(cachedPos);
                                    editor.revealPositionInCenter(cachedPos);
                                }
                                
                                // Cache cursor position on change
                                editor.onDidChangeCursorPosition((e) => {
                                    cursorCache.current[activeFile.id] = e.position;
                                });
                                
                                if (mouseDownDisposableRef.current) {
                                    mouseDownDisposableRef.current.dispose();
                                }
                                
                                mouseDownDisposableRef.current = editor.onMouseDown((e: any) => {
                                    if (e.target.type === monaco.editor.MouseTargetType.CONTENT_TEXT) {
                                        if (decorationsCollectionRef.current) {
                                            const model = editor.getModel();
                                            if (!model) return;
                                            const decs = model.getDecorationsInRange(e.target.range);
                                            const wikiDec = decs?.find((d: any) => d.options.inlineClassName?.startsWith('wikilink'));
                                            if (wikiDec) {
                                                const text = model.getValueInRange(wikiDec.range);
                                                const match = /\[\[([^\[\]]+)\]\]/.exec(text);
                                                if (match) {
                                                    const rawContent = match[1];
                                                    const target = rawContent.split('|')[0];
                                                    const targetWithExt = target.endsWith('.md') ? target : `${target}.md`;
                                                    
                                                    const allFiles = filesRef.current;
                                                    
                                                    const findNode = (nodes: any[], targetName: string): any => {
                                                        for (const n of nodes) {
                                                            if (n.type !== 'directory' && (n.name === targetName || n.path.endsWith(`/${targetName}`) || n.path.endsWith(`\\${targetName}`))) return n;
                                                            if (n.children) {
                                                                const found = findNode(n.children, targetName);
                                                                if (found) return found;
                                                            }
                                                        }
                                                        return null;
                                                    };
                                                    
                                                    const file = findNode(allFiles, targetWithExt);
                                                    
                                                    if (file) {
                                                        invoke('vault.get_metadata', { path: file.path }).then((metadata: any) => {
                                                            useAppStore.getState().setActiveFile(metadata);
                                                        }).catch(err => console.error("Failed to fetch metadata for backlink", err));
                                                    } else {
                                                        let parent = "";
                                                        let name = targetWithExt;
                                                        if (targetWithExt.includes('/')) {
                                                            const parts = targetWithExt.split('/');
                                                            name = parts.pop()!;
                                                            parent = parts.join('/');
                                                        }
                                                        useAppStore.getState().createNode(parent, name, false);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                });
                                
                                updateDecorations();
                            }}
                            options={{
                                wordWrap: 'on',
                                minimap: { enabled: false },
                                fontSize: 14,
                                lineHeight: 1.6,
                                padding: { top: 16 },
                                readOnly: activeFile.is_readonly,
                                fontFamily: "'Inter', 'Consolas', monospace",
                                renderWhitespace: 'selection'
                            }}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};
