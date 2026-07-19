import React from 'react';
import { useAppStore } from '../../core/store/appStore';
import { Moon, Sun, Monitor } from 'lucide-react';

export const GeneralSettings: React.FC = () => {
    const { globalConfig, updateGlobalConfig } = useAppStore();

    if (!globalConfig) return null;

    const handleThemeChange = (theme: string) => {
        updateGlobalConfig({ ...globalConfig, theme });
    };

    return (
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
            <div className="mt-8 border-t border-white/10 pt-6">
                <h3 className="text-sm font-medium text-gray-200 mb-4">Advanced</h3>
                <div className="flex items-center justify-between p-4 rounded-xl border border-white/10 bg-white/5">
                    <div>
                        <div className="text-sm font-medium text-gray-200">Developer Mode</div>
                        <div className="text-xs text-gray-400">Enable plugin debugging tools and verbose logging.</div>
                    </div>
                    <button
                        onClick={() => updateGlobalConfig({ ...globalConfig, developer_mode: !globalConfig.developer_mode })}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${globalConfig.developer_mode ? 'bg-blue-600' : 'bg-gray-600'}`}
                    >
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${globalConfig.developer_mode ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                </div>
            </div>
        </div>
    );
};
