import React, { useEffect } from 'react';
import { usePluginStore } from '../plugins/PluginStore';
import { pluginManager } from '../plugins/PluginManager';

export const PluginsSettings: React.FC = () => {
    const plugins = usePluginStore(state => state.plugins);

    useEffect(() => {
        // Initially load plugins
        pluginManager.loadPlugins();
    }, []);

    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-lg font-medium">Installed Plugins</h3>
                <p className="text-sm text-zinc-500 mb-4">Manage your community and official plugins here.</p>
                
                {plugins.length === 0 ? (
                    <div className="text-center py-8 text-zinc-500 border border-dashed rounded-lg border-zinc-300 dark:border-zinc-700">
                        No plugins installed.
                    </div>
                ) : (
                    <div className="border border-zinc-200 dark:border-zinc-800 rounded-lg overflow-hidden">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800">
                                    <th className="px-4 py-3 font-medium text-sm">Plugin</th>
                                    <th className="px-4 py-3 font-medium text-sm w-24">Version</th>
                                    <th className="px-4 py-3 font-medium text-sm w-32">Status</th>
                                    <th className="px-4 py-3 font-medium text-sm w-32 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                                {plugins.map(plugin => (
                                    <tr key={plugin.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/30">
                                        <td className="px-4 py-3">
                                            <div className="font-medium text-sm">{plugin.manifest.name}</div>
                                            <div className="text-xs text-zinc-500">{plugin.manifest.description}</div>
                                            {plugin.error && (
                                                <div className="text-xs text-red-500 mt-1 whitespace-pre-wrap">{plugin.error}</div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-sm text-zinc-600 dark:text-zinc-400">
                                            {plugin.manifest.version}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                                                plugin.state === 'enabled' ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' :
                                                plugin.state === 'error' ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' :
                                                'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-400'
                                            }`}>
                                                {plugin.state.charAt(0).toUpperCase() + plugin.state.slice(1)}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-right space-x-2">
                                            {plugin.state === 'enabled' ? (
                                                <button 
                                                    onClick={() => pluginManager.disablePlugin(plugin.id)}
                                                    className="text-sm px-3 py-1 rounded bg-zinc-200 text-zinc-800 hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600 transition-colors"
                                                >
                                                    Disable
                                                </button>
                                            ) : (
                                                <button 
                                                    onClick={() => pluginManager.enablePlugin(plugin.id)}
                                                    className="text-sm px-3 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                                                >
                                                    Enable
                                                </button>
                                            )}
                                            <button 
                                                onClick={() => pluginManager.removePlugin(plugin.id)}
                                                className="text-sm px-2 py-1 text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                                                title="Remove"
                                            >
                                                ×
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};
