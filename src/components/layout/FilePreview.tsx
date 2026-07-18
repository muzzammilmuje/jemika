import { useEffect, useState } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { invoke } from '@tauri-apps/api/core';
import Editor from '@monaco-editor/react';
import { FileQuestion, AlertCircle } from 'lucide-react';

export const FilePreview = () => {
    const activeFile = useAppStore(state => state.activeFile);
    const [content, setContent] = useState<string>("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!activeFile || activeFile.is_directory) return;

        let isMounted = true;
        setLoading(true);
        setError(null);

        // Fetch file content
        invoke<number[]>('vault.get_file', { path: activeFile.path })
            .then(bytes => {
                if (!isMounted) return;
                // Basic text decoding (assumes UTF-8)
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

    if (!activeFile) {
        return (
            <div className="w-full h-full bg-[#1e1e1e] flex flex-col items-center justify-center text-neutral-500">
                <FileQuestion size={48} className="mb-4 opacity-50" />
                <p>Select a file to preview</p>
            </div>
        );
    }

    if (activeFile.is_directory) {
        return (
            <div className="w-full h-full bg-[#1e1e1e] flex flex-col items-center justify-center text-neutral-500">
                <p>Cannot preview a directory</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="w-full h-full bg-[#1e1e1e] flex items-center justify-center text-neutral-500">
                Loading...
            </div>
        );
    }

    if (error) {
        return (
            <div className="w-full h-full bg-[#1e1e1e] flex flex-col items-center justify-center text-red-400">
                <AlertCircle size={48} className="mb-4" />
                <p>Error loading file:</p>
                <p className="text-sm opacity-80 mt-2 font-mono">{error}</p>
            </div>
        );
    }

    const mime = activeFile.mime_type || "";
    
    // Markdown or Text
    if (mime.includes('text') || activeFile.extension === 'md' || activeFile.extension === 'txt' || activeFile.extension === 'json' || activeFile.extension === 'ts' || activeFile.extension === 'tsx') {
        const language = activeFile.extension === 'md' ? 'markdown' 
                       : activeFile.extension === 'json' ? 'json'
                       : activeFile.extension === 'ts' || activeFile.extension === 'tsx' ? 'typescript'
                       : 'plaintext';
        
        return (
            <div className="w-full h-full bg-[#1e1e1e]">
                <Editor
                    height="100%"
                    language={language}
                    theme="vs-dark"
                    value={content}
                    onChange={() => {
                        // Debounce save logic here
                    }}
                    options={{
                        wordWrap: 'on',
                        minimap: { enabled: false },
                        fontSize: 14,
                        lineHeight: 1.6,
                        padding: { top: 16 },
                        readOnly: activeFile.is_readonly
                    }}
                />
            </div>
        );
    }

    // Unknown fallback
    return (
        <div className="w-full h-full bg-[#1e1e1e] flex flex-col items-center justify-center text-neutral-400">
            <FileQuestion size={64} className="mb-4 opacity-30" />
            <h2 className="text-lg font-semibold mb-2">{activeFile.filename}</h2>
            <p className="text-sm opacity-70 mb-4">{activeFile.mime_type || 'Unknown Type'}</p>
            <div className="bg-neutral-800 rounded p-4 text-xs font-mono text-neutral-500 w-64">
                <div>Size: {(activeFile.file_size / 1024).toFixed(2)} KB</div>
                <div>Modified: {activeFile.modified_at ? new Date(activeFile.modified_at).toLocaleString() : 'N/A'}</div>
            </div>
        </div>
    );
};
