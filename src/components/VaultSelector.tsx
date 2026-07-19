import React, { useEffect, useState } from 'react';
import { FolderOpen, Plus, Folder, Clock, Loader2, HardDrive, Cloud, Edit2, Trash2, Check, X } from 'lucide-react';
import { useAppStore } from '../core/store/appStore';

export const VaultSelector: React.FC = () => {
    const { globalConfig, isLoading, loadInitialState, createVault, openVault, openRecentVault, error, removeRecentVault, renameRecentVault } = useAppStore();
    const [editingVaultId, setEditingVaultId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState("");

    useEffect(() => {
        loadInitialState();
    }, []);

    const getVaultIcon = (path: string) => {
        if (path.toLowerCase().includes('icloud')) return <Cloud className="w-5 h-5 text-blue-400" />;
        return <HardDrive className="w-5 h-5 text-gray-400" />;
    };

    const formatTime = (isoString: string) => {
        try {
            const date = new Date(isoString);
            const now = new Date();
            const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 3600 * 24));
            if (diffDays === 0) return 'Last Opened Today';
            if (diffDays === 1) return 'Last Opened Yesterday';
            return `Last Opened ${diffDays} days ago`;
        } catch {
            return 'Last Opened Recently';
        }
    };

    if (isLoading && !globalConfig) {
        return (
            <div className="flex h-screen w-screen items-center justify-center bg-[#111111] text-gray-400">
                <Loader2 className="w-8 h-8 animate-spin" />
            </div>
        );
    }

    return (
        <div className="flex h-screen w-screen bg-[#111111] text-gray-200 overflow-hidden">
            <div className="flex-1 flex flex-col items-center justify-center p-12 overflow-y-auto">
                <div className="w-full max-w-4xl space-y-12">
                    
                    <div className="space-y-4 text-center">
                        <h1 className="text-5xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-emerald-400">
                            Welcome to ZeeVault
                        </h1>
                        <p className="text-lg text-gray-400">
                            Your modular, AI-powered engineering knowledge operating system.
                        </p>
                    </div>

                    {error && (
                        <div className="p-4 bg-red-900/30 border border-red-500/50 rounded-lg text-red-200">
                            {error}
                        </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        {/* Actions Panel */}
                        <div className="space-y-4">
                            <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
                                <Folder className="w-5 h-5 text-blue-400" />
                                Start
                            </h2>
                            <button
                                onClick={createVault}
                                disabled={isLoading}
                                className="w-full group flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-blue-500/50 transition-all duration-200 text-left disabled:opacity-50"
                            >
                                <div className="p-3 rounded-lg bg-blue-500/20 text-blue-400 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                                    <Plus className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="font-medium text-gray-200">Create New Vault</h3>
                                    <p className="text-sm text-gray-500">Initialize a new knowledge base</p>
                                </div>
                            </button>

                            <button
                                onClick={openVault}
                                disabled={isLoading}
                                className="w-full group flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 hover:border-emerald-500/50 transition-all duration-200 text-left disabled:opacity-50"
                            >
                                <div className="p-3 rounded-lg bg-emerald-500/20 text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                                    <FolderOpen className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="font-medium text-gray-200">Open Existing Vault</h3>
                                    <p className="text-sm text-gray-500">Browse your file system</p>
                                </div>
                            </button>
                        </div>

                        {/* Recent Vaults Panel */}
                        <div className="space-y-4">
                            <h2 className="text-xl font-semibold mb-6 flex items-center gap-2">
                                <Clock className="w-5 h-5 text-gray-400" />
                                Recent Vaults
                            </h2>
                            <div className="space-y-3">
                                {globalConfig?.recent_vaults && globalConfig.recent_vaults.length > 0 ? (
                                    globalConfig.recent_vaults.map((vault) => (
                                        <div
                                            key={vault.id}
                                            className="w-full flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all duration-200 text-left group"
                                        >
                                            <div 
                                                className="flex-1 flex items-center gap-4 min-w-0 cursor-pointer"
                                                onClick={() => {
                                                    if (editingVaultId !== vault.id) openRecentVault(vault.path);
                                                }}
                                            >
                                                <div className="p-2 rounded-lg bg-white/5">
                                                    {getVaultIcon(vault.path)}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    {editingVaultId === vault.id ? (
                                                        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
                                                            <input
                                                                type="text"
                                                                value={editingName}
                                                                onChange={e => setEditingName(e.target.value)}
                                                                className="bg-black/50 border border-blue-500 rounded px-2 py-1 text-sm text-white w-full outline-none"
                                                                autoFocus
                                                                onKeyDown={e => {
                                                                    if (e.key === 'Enter') {
                                                                        renameRecentVault(vault.id, editingName);
                                                                        setEditingVaultId(null);
                                                                    } else if (e.key === 'Escape') {
                                                                        setEditingVaultId(null);
                                                                    }
                                                                }}
                                                            />
                                                            <button 
                                                                onClick={() => {
                                                                    renameRecentVault(vault.id, editingName);
                                                                    setEditingVaultId(null);
                                                                }}
                                                                className="text-emerald-400 hover:text-emerald-300 p-1"
                                                            >
                                                                <Check size={16} />
                                                            </button>
                                                            <button 
                                                                onClick={() => setEditingVaultId(null)}
                                                                className="text-gray-400 hover:text-gray-300 p-1"
                                                            >
                                                                <X size={16} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <h3 className="font-medium text-gray-200 truncate">{vault.name}</h3>
                                                            <p className="text-xs text-gray-500 truncate mt-1">
                                                                {vault.path}
                                                            </p>
                                                        </>
                                                    )}
                                                </div>
                                                {editingVaultId !== vault.id && (
                                                    <div className="text-xs text-gray-500 whitespace-nowrap">
                                                        {formatTime(vault.last_opened)}
                                                    </div>
                                                )}
                                            </div>
                                            
                                            {editingVaultId !== vault.id && (
                                                <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setEditingVaultId(vault.id);
                                                            setEditingName(vault.name);
                                                        }}
                                                        className="p-2 text-gray-400 hover:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                                                        title="Rename vault"
                                                    >
                                                        <Edit2 size={16} />
                                                    </button>
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            removeRecentVault(vault.id);
                                                        }}
                                                        className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                                                        title="Remove from history"
                                                    >
                                                        <Trash2 size={16} />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    ))
                                ) : (
                                    <div className="p-8 text-center rounded-xl border border-dashed border-white/10">
                                        <p className="text-gray-500 text-sm">No recent vaults found.</p>
                                        <p className="text-gray-600 text-xs mt-1">Create or open one to get started.</p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
