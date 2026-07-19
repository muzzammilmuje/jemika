import React, { useState } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { X, Moon, Sun, Monitor, Trash2, Folder, Plug } from 'lucide-react';
import { PluginsSettings } from '../PluginsSettings';

export const SettingsModal: React.FC = () => {
    const { isSettingsOpen, setSettingsOpen, globalConfig, updateGlobalConfig, removeRecentVault } = useAppStore();
    const [activeTab, setActiveTab] = useState<'general' | 'vaults' | 'plugins'>('general');

    if (!isSettingsOpen || !globalConfig) return null;

    const handleThemeChange = (theme: string) => {
        updateGlobalConfig({ ...globalConfig, theme });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="bg-[#111111] border border-white/10 rounded-xl shadow-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                
                {/* Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
                    <h2 className="text-xl font-semibold text-gray-200">Settings</h2>
                    <button 
                        onClick={() => setSettingsOpen(false)}
                        className="p-2 rounded-lg hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                    >
                        <X size={20} />
                    </button>
                </div>

                <div className="flex flex-1 overflow-hidden">
                    {/* Sidebar Tabs */}
                    <div className="w-48 bg-black/20 border-r border-white/10 p-4 space-y-2">
                        <button
                            onClick={() => setActiveTab('general')}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                activeTab === 'general' ? 'bg-blue-500/20 text-blue-400' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                            }`}
                        >
                            General
                        </button>
                        <button
                            onClick={() => setActiveTab('vaults')}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                activeTab === 'vaults' ? 'bg-blue-500/20 text-blue-400' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                            }`}
                        >
                            Manage Vaults
                        </button>
                        <button
                            onClick={() => setActiveTab('plugins')}
                            className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                activeTab === 'plugins' ? 'bg-blue-500/20 text-blue-400' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                            }`}
                        >
                            <div className="flex items-center gap-2">
                                <Plug size={16} /> Plugins
                            </div>
                        </button>
                    </div>

                    {/* Content Area */}
                    <div className="flex-1 p-6 overflow-y-auto">
                        {activeTab === 'general' && (
                            <div className="space-y-6">
                                <div>
                                    <h3 className="text-sm font-medium text-gray-200 mb-4">Appearance</h3>
                                    <div className="grid grid-cols-3 gap-4">
                                        <button
                                            onClick={() => handleThemeChange('light')}
                                            className={`flex flex-col items-center gap-2 p-4 rounded-xl border ${globalConfig.theme === 'light' ? 'border-blue-500 bg-blue-500/10 text-blue-400' : 'border-white/10 bg-white/5 text-gray-400 hover:bg-white/10'}`}
                                        >
                                            <Sun size={24} />
                                            <span className="text-sm font-medium">Light</span>
                                        </button>
                                        <button
                                            onClick={() => handleThemeChange('dark')}
                                            className={`flex flex-col items-center gap-2 p-4 rounded-xl border ${globalConfig.theme === 'dark' ? 'border-blue-500 bg-blue-500/10 text-blue-400' : 'border-white/10 bg-white/5 text-gray-400 hover:bg-white/10'}`}
                                        >
                                            <Moon size={24} />
                                            <span className="text-sm font-medium">Dark</span>
                                        </button>
                                        <button
                                            onClick={() => handleThemeChange('system')}
                                            className={`flex flex-col items-center gap-2 p-4 rounded-xl border ${globalConfig.theme === 'system' ? 'border-blue-500 bg-blue-500/10 text-blue-400' : 'border-white/10 bg-white/5 text-gray-400 hover:bg-white/10'}`}
                                        >
                                            <Monitor size={24} />
                                            <span className="text-sm font-medium">System</span>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'vaults' && (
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
                        )}

                        {activeTab === 'plugins' && (
                            <div className="space-y-6">
                                <PluginsSettings />
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
