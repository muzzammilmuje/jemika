import React, { useEffect } from 'react';
import { FolderOpen, Plus, Folder, Clock, Loader2, HardDrive, Cloud } from 'lucide-react';
import { useAppStore } from '../core/store/appStore';

export const VaultSelector: React.FC = () => {
    const { globalConfig, isLoading, loadInitialState, createVault, openVault, openRecentVault, error } = useAppStore();

    useEffect(() => {
        loadInitialState();
    }, []);

    const getVaultIcon = (name: string, path: string) => {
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
                            Welcome to MujeOS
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
                                        <button
                                            key={vault.id}
                                            onClick={() => openRecentVault(vault.path)}
                                            disabled={isLoading}
                                            className="w-full flex items-center gap-4 p-4 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 transition-all duration-200 text-left disabled:opacity-50"
                                        >
                                            <div className="p-2 rounded-lg bg-white/5">
                                                {getVaultIcon(vault.name, vault.path)}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <h3 className="font-medium text-gray-200 truncate">{vault.name}</h3>
                                                <p className="text-xs text-gray-500 truncate mt-1">
                                                    {vault.path}
                                                </p>
                                            </div>
                                            <div className="text-xs text-gray-500 whitespace-nowrap">
                                                {formatTime(vault.last_opened)}
                                            </div>
                                        </button>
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
