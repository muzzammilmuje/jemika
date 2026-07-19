import React, { useState } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { X, Plug } from 'lucide-react';
import { settingsRegistry, SettingsPage } from '../../plugins/SettingsRegistry';

export const SettingsModal: React.FC = () => {
    const { isSettingsOpen, setSettingsOpen, globalConfig } = useAppStore();
    
    const [pluginPages, setPluginPages] = useState<SettingsPage[]>([]);
    const [activeTab, setActiveTab] = useState<string>('core:general');

    React.useEffect(() => {
        if (!isSettingsOpen) return;
        const updatePages = () => {
            const pages = settingsRegistry.getPages();
            setPluginPages(pages);
            if (!activeTab && pages.length > 0) {
                setActiveTab(pages[0].id);
            }
        };
        updatePages();
        return settingsRegistry.subscribe(updatePages);
    }, [isSettingsOpen, activeTab]);

    if (!isSettingsOpen || !globalConfig) return null;

    // Split core vs plugin pages if we want to visually separate them
    const corePages = pluginPages.filter(p => p.pluginId === 'core');
    const extensionPages = pluginPages.filter(p => p.pluginId !== 'core');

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
                    <div className="w-48 bg-black/20 border-r border-white/10 p-4 space-y-2 overflow-y-auto">
                        
                        {corePages.map(page => (
                            <button
                                key={page.id}
                                onClick={() => setActiveTab(page.id)}
                                className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                                    activeTab === page.id ? 'bg-blue-500/20 text-blue-400' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                                }`}
                            >
                                {page.icon} 
                                <span className="truncate">{page.title}</span>
                            </button>
                        ))}

                        {extensionPages.length > 0 && (
                            <div className="pt-4 mt-4 border-t border-white/10 space-y-2">
                                <div className="px-3 text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Plugin Settings</div>
                                {extensionPages.map(page => (
                                    <button
                                        key={page.id}
                                        onClick={() => setActiveTab(page.id)}
                                        className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                                            activeTab === page.id ? 'bg-blue-500/20 text-blue-400' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'
                                        }`}
                                    >
                                        {page.icon || <Plug size={16} />} 
                                        <span className="truncate">{page.title}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Content Area */}
                    <div className="flex-1 p-6 overflow-y-auto">
                        {pluginPages.find(p => p.id === activeTab) && (
                            <div className="space-y-6">
                                {pluginPages.find(p => p.id === activeTab)?.component}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
