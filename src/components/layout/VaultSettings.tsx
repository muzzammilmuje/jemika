import React from 'react';
import { useAppStore } from '../../core/store/appStore';
import { Folder, Trash2 } from 'lucide-react';

export const VaultSettings: React.FC = () => {
    const { globalConfig, removeRecentVault } = useAppStore();

    if (!globalConfig) return null;

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-sm font-medium text-gray-200 mb-4">Recent Vaults</h3>
                <p className="text-xs text-gray-500 mb-4">
                    Removing a vault from this list does not delete the files from your system.
                </p>
                <div className="space-y-2">
                    {globalConfig.recent_vaults.length === 0 && (
                        <div className="text-center py-8 text-gray-500 text-sm italic">
                            No recent vaults found.
                        </div>
                    )}
                    {globalConfig.recent_vaults.map((vault) => (
                        <div key={vault.id} className="flex items-center justify-between p-3 rounded-lg bg-white/5 border border-white/5">
                            <div className="flex items-center gap-3 overflow-hidden">
                                <Folder className="w-4 h-4 text-gray-400 flex-shrink-0" />
                                <div className="flex flex-col min-w-0">
                                    <span className="text-sm text-gray-200 font-medium truncate">{vault.name}</span>
                                    <span className="text-xs text-gray-500 truncate">{vault.path}</span>
                                </div>
                            </div>
                            <button
                                onClick={() => removeRecentVault(vault.id)}
                                className="p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors flex-shrink-0 ml-4"
                                title="Remove from history"
                            >
                                <Trash2 size={16} />
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};
