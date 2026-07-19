import React, { useEffect, useState, useMemo } from 'react';
import { usePluginStore } from '../../plugins/PluginStore';
import { pluginManager } from '../../plugins/PluginManager';
import { useAppStore } from '../../core/store/appStore';
import { getAvailableExamples, installExamplePlugin } from '../../plugins/PluginBootstrapper';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export const PluginManagerUI: React.FC = () => {
    const plugins = usePluginStore(state => state.plugins);
    const developerMode = useAppStore(state => state.globalConfig?.developer_mode);
    const [debugPluginId, setDebugPluginId] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isInstalling, setIsInstalling] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [availableExamples, setAvailableExamples] = useState<string[]>([]);
    
    // Abstracting data source for future marketplace compatibility
    const dataSource = useMemo(() => plugins, [plugins]);

    useEffect(() => {
        pluginManager.loadPlugins();
        getAvailableExamples().then(setAvailableExamples).catch(console.error);
    }, []);

    const filteredPlugins = useMemo(() => {
        const query = searchQuery.toLowerCase();
        return dataSource.filter(p => {
            const m = p.manifest;
            return m.name.toLowerCase().includes(query) || 
                   m.description.toLowerCase().includes(query) || 
                   m.author.toLowerCase().includes(query) ||
                   m.keywords?.some(k => k.toLowerCase().includes(query));
        });
    }, [dataSource, searchQuery]);

    const handleInstallFromFolder = async () => {
        try {
            setError(null);
            const folderPath = await open({ directory: true, multiple: false });
            if (!folderPath) return; // Cancelled
            
            setIsInstalling(true);
            const installedId: string = await invoke("plugin_install_from_folder", { folderPath });
            await pluginManager.installPlugin(installedId, true);
        } catch (e: any) {
            setError(`Installation failed: ${e.message || String(e)}`);
            console.error(e);
        } finally {
            setIsInstalling(false);
        }
    };

    const handleInstallFromZip = async () => {
        try {
            setError(null);
            const zipPath = await open({ directory: false, multiple: false, filters: [{ name: 'ZIP Files', extensions: ['zip'] }] });
            if (!zipPath) return; // Cancelled
            
            setIsInstalling(true);
            const installedId: string = await invoke("plugin_install_from_zip", { zipPath });
            await pluginManager.installPlugin(installedId, true);
        } catch (e: any) {
            setError(`Installation failed: ${e.message || String(e)}`);
            console.error(e);
        } finally {
            setIsInstalling(false);
        }
    };

    const handleInstallExample = async (exampleId: string) => {
        try {
            setIsInstalling(true);
            setError(null);
            await installExamplePlugin(exampleId);
            await pluginManager.installPlugin(exampleId, true);
        } catch (e: any) {
            setError(`Failed to install example ${exampleId}: ${e.message || String(e)}`);
        } finally {
            setIsInstalling(false);
        }
    };

    const handleAction = async (action: 'enable' | 'disable' | 'reload' | 'remove', id: string) => {
        try {
            setError(null);
            if (action === 'enable') await pluginManager.enablePlugin(id);
            if (action === 'disable') {
                if (!window.confirm(`Are you sure you want to disable ${id}?`)) return;
                await pluginManager.disablePlugin(id);
            }
            if (action === 'reload') await pluginManager.reloadPlugin(id);
            if (action === 'remove') {
                if (!window.confirm(`Are you sure you want to completely uninstall ${id}?`)) return;
                await pluginManager.removePlugin(id);
            }
        } catch (e: any) {
            setError(`Failed to ${action} ${id}: ${e.message || String(e)}`);
        }
    };

    const getStatusBadge = (state: string) => {
        switch (state) {
            case 'enabled': return <span className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 px-2 py-0.5 rounded text-xs font-medium">Enabled</span>;
            case 'disabled': return <span className="bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-400 px-2 py-0.5 rounded text-xs font-medium">Disabled</span>;
            case 'error': return <span className="bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400 px-2 py-0.5 rounded text-xs font-medium">Error</span>;
            case 'broken': return <span className="bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400 px-2 py-0.5 rounded text-xs font-medium">Broken</span>;
            default: return <span className="bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-400 px-2 py-0.5 rounded text-xs font-medium">{state}</span>;
        }
    };

    return (
        <div className="space-y-6 max-w-5xl mx-auto">
            <div>
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="text-xl font-bold">Plugin Manager</h3>
                        <p className="text-sm text-zinc-500">Discover, install, and manage plugins locally.</p>
                    </div>
                    <div className="flex gap-2">
                        {developerMode && (
                            <div className="px-3 py-1 bg-yellow-500/10 text-yellow-500 rounded text-xs font-semibold uppercase tracking-wider border border-yellow-500/20 flex items-center">
                                Dev Mode
                            </div>
                        )}
                        <button 
                            onClick={handleInstallFromFolder}
                            disabled={isInstalling}
                            className="text-sm px-3 py-1.5 rounded bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition-colors disabled:opacity-50"
                        >
                            Install Folder
                        </button>
                        <button 
                            onClick={handleInstallFromZip}
                            disabled={isInstalling}
                            className="text-sm px-3 py-1.5 rounded bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 transition-colors disabled:opacity-50"
                        >
                            Install ZIP
                        </button>
                    </div>
                </div>

                {error && (
                    <div className="mb-4 p-3 bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400 rounded text-sm flex justify-between">
                        <span>{error}</span>
                        <button onClick={() => setError(null)} className="font-bold ml-4 hover:opacity-70">×</button>
                    </div>
                )}

                <div className="mb-6 space-y-4">
                    {availableExamples.length > 0 && (
                        <div className="p-4 rounded-lg bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30">
                            <h4 className="text-sm font-semibold mb-2 text-blue-800 dark:text-blue-300">Available Examples</h4>
                            <div className="flex gap-2 flex-wrap">
                                {availableExamples.map(exampleId => {
                                    const isInstalled = plugins.some(p => p.id === exampleId);
                                    return (
                                        <button 
                                            key={exampleId}
                                            onClick={() => handleInstallExample(exampleId)}
                                            disabled={isInstalling || isInstalled}
                                            className="text-xs px-2 py-1 rounded bg-blue-100 text-blue-800 dark:bg-blue-800 dark:text-blue-100 hover:bg-blue-200 dark:hover:bg-blue-700 transition-colors disabled:opacity-50"
                                        >
                                            {isInstalled ? 'Installed: ' : 'Install: '} {exampleId}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>

                <div className="mb-4">
                    <input 
                        type="text" 
                        placeholder="Search plugins by name, author, keyword..." 
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full px-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>
                
                {filteredPlugins.length === 0 ? (
                    <div className="text-center py-12 text-zinc-500 border border-dashed rounded-lg border-zinc-300 dark:border-zinc-700">
                        {plugins.length === 0 ? 'No plugins installed.' : 'No plugins match your search.'}
                    </div>
                ) : (
                    <div className="space-y-3">
                        {filteredPlugins.map(plugin => (
                            <div key={plugin.id} className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden bg-white dark:bg-zinc-900/50 p-4 transition-all hover:shadow-sm">
                                <div className="flex justify-between items-start">
                                    <div className="flex-1 min-w-0 pr-4">
                                        <div className="flex items-center gap-2 mb-1">
                                            <h4 className="font-semibold text-base truncate">{plugin.manifest.name}</h4>
                                            <span className="text-xs text-zinc-500 font-mono">v{plugin.manifest.version}</span>
                                            {getStatusBadge(plugin.state)}
                                        </div>
                                        <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-2">{plugin.manifest.description}</p>
                                        
                                        <div className="flex items-center gap-4 text-xs text-zinc-500 mb-2">
                                            <span>By {plugin.manifest.author}</span>
                                            {plugin.manifest.keywords && plugin.manifest.keywords.length > 0 && (
                                                <div className="flex gap-1">
                                                    {plugin.manifest.keywords.map(k => (
                                                        <span key={k} className="px-1.5 py-0.5 bg-zinc-100 dark:bg-zinc-800 rounded text-[10px]">{k}</span>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                        
                                        {plugin.error && (
                                            <div className="text-xs text-red-500 mt-2 bg-red-50 dark:bg-red-900/10 p-2 rounded whitespace-pre-wrap font-mono">
                                                {plugin.error}
                                            </div>
                                        )}
                                    </div>
                                    
                                    <div className="flex flex-col gap-2 items-end min-w-[120px]">
                                        {plugin.state === 'enabled' ? (
                                            <button 
                                                onClick={() => handleAction('disable', plugin.id)}
                                                className="w-full text-center text-sm px-3 py-1.5 rounded bg-zinc-200 text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600 transition-colors"
                                            >
                                                Disable
                                            </button>
                                        ) : (
                                            <button 
                                                onClick={() => handleAction('enable', plugin.id)}
                                                className="w-full text-center text-sm px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                                            >
                                                Enable
                                            </button>
                                        )}
                                        
                                        <div className="flex gap-2 w-full">
                                            {developerMode && plugin.state === 'enabled' && (
                                                <button 
                                                    onClick={() => handleAction('reload', plugin.id)}
                                                    className="flex-1 text-center text-xs px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                                                >
                                                    Reload
                                                </button>
                                            )}
                                            <button 
                                                onClick={() => handleAction('remove', plugin.id)}
                                                className="flex-1 text-center text-xs px-2 py-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-900/10 transition-colors border border-transparent hover:border-red-200 dark:hover:border-red-900/30"
                                            >
                                                Uninstall
                                            </button>
                                        </div>
                                        <button 
                                            onClick={() => setDebugPluginId(debugPluginId === plugin.id ? null : plugin.id)}
                                            className="text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 mt-1"
                                        >
                                            {debugPluginId === plugin.id ? 'Hide Details' : 'Details'}
                                        </button>
                                    </div>
                                </div>
                                
                                {debugPluginId === plugin.id && (
                                    <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 text-sm">
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <h4 className="text-xs font-semibold text-zinc-500 uppercase mb-2">Permissions Request</h4>
                                                <div className="flex gap-2 flex-wrap">
                                                    {!plugin.manifest.permissions || plugin.manifest.permissions.length === 0 ? (
                                                        <span className="text-sm text-zinc-500 italic">No permissions requested.</span>
                                                    ) : (
                                                        plugin.manifest.permissions.map(p => {
                                                            let color = "bg-zinc-200 dark:bg-zinc-800";
                                                            if (p.includes("Write") || p.includes("Network")) color = "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400";
                                                            return (
                                                                <span key={p} className={`px-2 py-1 rounded text-xs flex items-center gap-1 ${color}`}>
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70"></span>
                                                                    {p}
                                                                </span>
                                                            )
                                                        })
                                                    )}
                                                </div>
                                            </div>
                                            
                                            {developerMode && (
                                                <div>
                                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase mb-2">Plugin Health</h4>
                                                    <div className="bg-black/90 rounded p-2 max-h-32 overflow-y-auto font-mono text-[10px] text-green-400 whitespace-pre-wrap">
                                                        {!plugin.logs || plugin.logs.length === 0 ? (
                                                            <div className="text-zinc-500">No logs recorded.</div>
                                                        ) : (
                                                            plugin.logs.map((log, i) => {
                                                                const date = new Date(log.timestamp);
                                                                const timeStr = `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}:${date.getSeconds().toString().padStart(2, '0')}`;
                                                                return (
                                                                    <div key={i} className="py-0.5">
                                                                        <span className="text-zinc-500">[{timeStr}]</span> {log.message}
                                                                    </div>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};
