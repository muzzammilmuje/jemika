import { useState, useEffect, KeyboardEvent, useMemo } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { parseTags, parseCustomMetadata } from '../../core/utils/metadata';
import { Tag, Plus, X, Info, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { pdfService, PDFMetadata } from '../../pdf/PDFService';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export const MetadataPanel = () => {
    const { activeFile, updateFileTags, updateFileCustomMetadata } = useAppStore();
    const [tagInput, setTagInput] = useState('');
    const [newKey, setNewKey] = useState('');
    const [newValue, setNewValue] = useState('');
    const [isAddingMeta, setIsAddingMeta] = useState(false);

    // State for UI to prevent stale data and handle fast updates
    const [localTags, setLocalTags] = useState<string[]>([]);
    const [localMeta, setLocalMeta] = useState<Record<string, string>>({});

    const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
    const [saveError, setSaveError] = useState<string | null>(null);

    const [pdfMetadata, setPdfMetadata] = useState<PDFMetadata | null>(null);

    useEffect(() => {
        if (activeFile) {
            setLocalTags(parseTags(activeFile.tags));
            setLocalMeta(parseCustomMetadata(activeFile.custom_metadata));
            
            if (activeFile.extension === 'pdf') {
                // Ensure PDF is loaded first
                setTimeout(async () => {
                    try {
                        await pdfService.openDocument(activeFile);
                        const meta = await pdfService.getMetadata(activeFile.id);
                        setPdfMetadata(meta);
                    } catch (e) {
                        console.error("Failed to load PDF metadata", e);
                    }
                }, 500);
            } else {
                setPdfMetadata(null);
            }
        } else {
            setLocalTags([]);
            setLocalMeta({});
            setPdfMetadata(null);
        }
        setTagInput('');
        setNewKey('');
        setNewValue('');
        setIsAddingMeta(false);
        setSaveStatus('idle');
        setSaveError(null);
    }, [activeFile]);

    // Check for unsaved changes
    const hasUnsavedChanges = useMemo(() => {
        if (!activeFile) return false;
        const originalTags = parseTags(activeFile.tags);
        const originalMeta = parseCustomMetadata(activeFile.custom_metadata);
        
        const tagsChanged = JSON.stringify(localTags) !== JSON.stringify(originalTags);
        const metaChanged = JSON.stringify(localMeta) !== JSON.stringify(originalMeta);
        
        return tagsChanged || metaChanged;
    }, [localTags, localMeta, activeFile]);

    // Clear saved status after a few seconds
    useEffect(() => {
        if (saveStatus === 'saved') {
            const timer = setTimeout(() => setSaveStatus('idle'), 3000);
            return () => clearTimeout(timer);
        }
    }, [saveStatus]);

    if (!activeFile) {
        return (
            <div className="w-full h-full bg-neutral-900 flex flex-col items-center justify-center p-4 text-neutral-500 border-l border-neutral-800">
                <Info size={32} className="opacity-50 mb-4" />
                <p className="text-sm">Select a file to view properties</p>
            </div>
        );
    }

    const wrapSave = async (saveFn: () => Promise<void>) => {
        setSaveStatus('saving');
        setSaveError(null);
        try {
            await saveFn();
            setSaveStatus('saved');
        } catch (e: any) {
            setSaveStatus('error');
            setSaveError(e.toString());
            
            // Revert local state to match activeFile since save failed
            if (activeFile) {
                setLocalTags(parseTags(activeFile.tags));
                setLocalMeta(parseCustomMetadata(activeFile.custom_metadata));
            }
        }
    };

    const handleAddTag = async (e: KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && tagInput.trim()) {
            const newTag = tagInput.trim();
            if (!localTags.includes(newTag)) {
                const updatedTags = [...localTags, newTag];
                setLocalTags(updatedTags);
                await wrapSave(() => updateFileTags(activeFile.id, activeFile.path, updatedTags));
            }
            setTagInput('');
        }
    };

    const handleRemoveTag = async (tagToRemove: string) => {
        const updatedTags = localTags.filter(t => t !== tagToRemove);
        setLocalTags(updatedTags);
        await wrapSave(() => updateFileTags(activeFile.id, activeFile.path, updatedTags));
    };

    const handleAddMeta = async () => {
        if (newKey.trim() && newValue.trim()) {
            const updatedMeta = { ...localMeta, [newKey.trim()]: newValue.trim() };
            setLocalMeta(updatedMeta);
            await wrapSave(() => updateFileCustomMetadata(activeFile.id, activeFile.path, updatedMeta));
            setNewKey('');
            setNewValue('');
            setIsAddingMeta(false);
        }
    };

    const handleRemoveMeta = async (keyToRemove: string) => {
        const updatedMeta = { ...localMeta };
        delete updatedMeta[keyToRemove];
        setLocalMeta(updatedMeta);
        await wrapSave(() => updateFileCustomMetadata(activeFile.id, activeFile.path, updatedMeta));
    };

    const handleUpdateMetaValue = async (key: string, value: string) => {
        const updatedMeta = { ...localMeta, [key]: value };
        setLocalMeta(updatedMeta);
        // Only trigger save if it actually changed to prevent spamming
        const originalMeta = parseCustomMetadata(activeFile.custom_metadata);
        if (originalMeta[key] !== value) {
            await wrapSave(() => updateFileCustomMetadata(activeFile.id, activeFile.path, updatedMeta));
        }
    };

    return (
        <div className="w-full h-full bg-neutral-900 border-l border-neutral-800 flex flex-col overflow-hidden relative">
            <div className="p-4 border-b border-neutral-800 flex flex-col gap-2 flex-shrink-0">
                <div>
                    <h2 className="text-sm font-semibold text-neutral-200">Properties</h2>
                    <p className="text-[10px] text-neutral-500 truncate mt-1" title={activeFile.path}>
                        {activeFile.filename}
                    </p>
                </div>
                
                {/* Status Indicator */}
                <div className="flex items-center text-xs h-5">
                    {saveStatus === 'saving' && (
                        <span className="text-blue-400 flex items-center">
                            <Loader2 size={12} className="animate-spin mr-1.5" />
                            Saving...
                        </span>
                    )}
                    {saveStatus === 'saved' && (
                        <span className="text-green-400 flex items-center">
                            <CheckCircle2 size={12} className="mr-1.5" />
                            Saved
                        </span>
                    )}
                    {saveStatus === 'error' && (
                        <span className="text-red-400 flex items-center" title={saveError || "Error"}>
                            <AlertCircle size={12} className="mr-1.5" />
                            Save failed
                        </span>
                    )}
                    {saveStatus === 'idle' && hasUnsavedChanges && (
                        <span className="text-amber-400 flex items-center">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mr-1.5" />
                            Unsaved changes
                        </span>
                    )}
                </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
                {/* Tags Section */}
                <div className="mb-6">
                    <div className="flex items-center text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">
                        <Tag size={12} className="mr-1.5" />
                        Tags
                    </div>
                    
                    <div className="flex flex-wrap gap-2 mb-3">
                        {localTags.map(tag => (
                            <div key={tag} className="flex items-center bg-blue-900/30 text-blue-400 border border-blue-800/50 rounded-full px-2.5 py-0.5 text-xs group">
                                <span>{tag}</span>
                                <button 
                                    onClick={() => handleRemoveTag(tag)}
                                    className="ml-1.5 text-blue-400/50 hover:text-blue-300 focus:outline-none transition-colors"
                                >
                                    <X size={10} />
                                </button>
                            </div>
                        ))}
                    </div>

                    <input
                        type="text"
                        placeholder="Add tag..."
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={handleAddTag}
                        className="w-full bg-neutral-950 border border-neutral-800 rounded py-1 px-2.5 text-sm text-neutral-300 focus:outline-none focus:border-neutral-700 transition-colors"
                    />
                </div>

                {/* Custom Metadata Section */}
                <div>
                    <div className="flex items-center justify-between mb-3">
                        <div className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                            Metadata
                        </div>
                        <button 
                            onClick={() => setIsAddingMeta(!isAddingMeta)}
                            className="text-neutral-500 hover:text-neutral-300 transition-colors"
                        >
                            <Plus size={14} />
                        </button>
                    </div>

                    {pdfMetadata && (
                        <div className="flex flex-col gap-1 mb-4 border-b border-neutral-800 pb-3">
                            <div className="text-[10px] font-semibold text-neutral-600 uppercase mb-1">PDF Info</div>
                            {Object.entries(pdfMetadata).map(([key, value]) => {
                                if (!value) return null;
                                return (
                                    <div key={key} className="flex items-start">
                                        <div className="w-1/3 text-xs text-neutral-500 py-1 pr-2 truncate capitalize">
                                            {key}
                                        </div>
                                        <div className="w-2/3 text-xs text-neutral-300 py-1 break-words">
                                            {value}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="flex flex-col gap-2 mb-3">
                        {Object.entries(localMeta).map(([key, value]) => (
                            <div key={key} className="flex items-start group">
                                <div className="w-1/3 text-xs text-neutral-400 py-1.5 pr-2 truncate" title={key}>
                                    {key}
                                </div>
                                <div className="w-2/3 flex items-center relative">
                                    <input
                                        type="text"
                                        value={value}
                                        onChange={(e) => setLocalMeta({ ...localMeta, [key]: e.target.value })}
                                        onBlur={(e) => handleUpdateMetaValue(key, e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') handleUpdateMetaValue(key, e.currentTarget.value) }}
                                        className="w-full bg-transparent hover:bg-neutral-800 focus:bg-neutral-950 border border-transparent focus:border-neutral-700 rounded py-1 px-2 text-sm text-neutral-200 focus:outline-none transition-colors"
                                    />
                                    <button
                                        onClick={() => handleRemoveMeta(key)}
                                        className="absolute right-2 opacity-0 group-hover:opacity-100 text-neutral-600 hover:text-red-400 transition-opacity"
                                    >
                                        <X size={12} />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    {isAddingMeta && (
                        <div className="flex flex-col gap-2 p-3 border border-neutral-800 rounded bg-neutral-950/50 mt-2">
                            <input
                                type="text"
                                placeholder="Key (e.g. Author)"
                                value={newKey}
                                onChange={(e) => setNewKey(e.target.value)}
                                className="w-full bg-neutral-900 border border-neutral-800 rounded py-1 px-2 text-sm text-neutral-300 focus:outline-none focus:border-neutral-700 transition-colors"
                            />
                            <input
                                type="text"
                                placeholder="Value"
                                value={newValue}
                                onChange={(e) => setNewValue(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter') handleAddMeta() }}
                                className="w-full bg-neutral-900 border border-neutral-800 rounded py-1 px-2 text-sm text-neutral-300 focus:outline-none focus:border-neutral-700 transition-colors"
                            />
                            <div className="flex justify-end mt-1">
                                <button 
                                    onClick={handleAddMeta}
                                    disabled={!newKey.trim() || !newValue.trim()}
                                    className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs py-1 px-3 rounded transition-colors"
                                >
                                    Add
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
