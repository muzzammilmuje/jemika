import React, { useState, useEffect } from 'react';
import { aiManager } from '../../ai/AIManager';
import { providerRegistry } from '../../ai/ProviderRegistry';
import { OpenAIProvider } from '../../ai/providers/OpenAIProvider';
import { GeminiProvider } from '../../ai/providers/GeminiProvider';
import { OllamaProvider } from '../../ai/providers/OllamaProvider';
import { OpenRouterProvider } from '../../ai/providers/OpenRouterProvider';
import { ProviderConfiguration, ModelInfo } from '../../ai/providers/AIProvider';

export const AISettings: React.FC = () => {
    const [providers, setProviders] = useState<{id: string, name: string}[]>([]);
    const [activeProvider, setActiveProvider] = useState<string>('');
    const [models, setModels] = useState<ModelInfo[]>([]);
    const [activeModel, setActiveModel] = useState<string>('');
    const [config, setConfig] = useState<ProviderConfiguration>({});
    
    const [testResult, setTestResult] = useState<{success: boolean, message: string} | null>(null);
    const [isTesting, setIsTesting] = useState(false);

    useEffect(() => {
        // Register initial providers if not already done
        if (providerRegistry.getProviders().length === 0) {
            providerRegistry.registerProvider(new OpenAIProvider());
            providerRegistry.registerProvider(new GeminiProvider());
            providerRegistry.registerProvider(new OllamaProvider());
            providerRegistry.registerProvider(new OpenRouterProvider());
        }

        const availProviders = providerRegistry.getProviders().map(p => ({ id: p.id, name: p.name }));
        setProviders(availProviders);

        const currentActive = aiManager.getActiveProviderId() || availProviders[0]?.id || '';
        setActiveProvider(currentActive);
        if (currentActive) {
            loadProviderData(currentActive);
        }
    }, []);

    const loadProviderData = async (providerId: string) => {
        const pConfig = await providerRegistry.getConfiguration(providerId);
        setConfig(pConfig);
        try {
            await aiManager.setActiveProvider(providerId);
            const m = await aiManager.listModels();
            setModels(m);
            const currentModel = aiManager.getActiveModelId() || m[0]?.id || '';
            setActiveModel(currentModel);
            if (currentModel) {
                aiManager.setActiveModel(currentModel);
            }
        } catch (e) {
            // models might fail if config is missing
            setModels([]);
        }
    };

    const handleProviderChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const val = e.target.value;
        setActiveProvider(val);
        loadProviderData(val);
    };

    const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const val = e.target.value;
        setActiveModel(val);
        aiManager.setActiveModel(val);
    };

    const handleConfigChange = (key: string, value: any) => {
        setConfig(prev => ({ ...prev, [key]: value }));
    };

    const handleSave = async () => {
        if (activeProvider) {
            await providerRegistry.setConfiguration(activeProvider, config);
            await loadProviderData(activeProvider);
            setTestResult({ success: true, message: 'Settings saved' });
            setTimeout(() => setTestResult(null), 3000);
        }
    };

    const handleTestConnection = async () => {
        if (!activeProvider) return;
        setIsTesting(true);
        setTestResult(null);
        
        try {
            await providerRegistry.setConfiguration(activeProvider, config);
            const provider = providerRegistry.getProvider(activeProvider);
            if (provider) {
                await provider.initialize(config);
                const res = await provider.testConnection();
                setTestResult({ success: res.success, message: res.message || (res.success ? 'Success' : 'Failed') });
                if (res.success) {
                    await loadProviderData(activeProvider);
                }
            }
        } catch (e: any) {
            setTestResult({ success: false, message: e.message || 'Unknown error' });
        } finally {
            setIsTesting(false);
        }
    };

    return (
        <div className="p-4 text-gray-200">
            <h3 className="text-lg font-bold mb-4">AI Platform Settings</h3>
            
            <div className="mb-4">
                <label className="block text-sm font-medium mb-1">Active AI Provider</label>
                <select 
                    className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                    value={activeProvider}
                    onChange={handleProviderChange}
                >
                    {providers.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                </select>
            </div>

            <div className="mb-4">
                <label className="block text-sm font-medium mb-1">Active Model</label>
                <select 
                    className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                    value={activeModel}
                    onChange={handleModelChange}
                >
                    {models.length === 0 && <option value="">No models available (Check config)</option>}
                    {models.map(m => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                </select>
            </div>

            <div className="mb-4">
                <label className="block text-sm font-medium mb-1">API Key</label>
                <input 
                    type="password" 
                    className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                    value={config.apiKey || ''}
                    onChange={e => handleConfigChange('apiKey', e.target.value)}
                    placeholder="Enter API Key (if required)"
                />
                <p className="text-xs text-gray-400 mt-1">Keys are stored securely and never in plain configuration files.</p>
            </div>

            {activeProvider !== 'openai' && activeProvider !== 'gemini' && (
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-1">Endpoint URL</label>
                    <input 
                        type="text" 
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                        value={config.endpoint || ''}
                        onChange={e => handleConfigChange('endpoint', e.target.value)}
                        placeholder="e.g. http://localhost:11434/api"
                    />
                </div>
            )}

            <div className="grid grid-cols-2 gap-4 mb-4">
                <div>
                    <label className="block text-sm font-medium mb-1">Temperature</label>
                    <input 
                        type="number" 
                        step="0.1"
                        min="0"
                        max="2"
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                        value={config.temperature ?? 0.7}
                        onChange={e => handleConfigChange('temperature', parseFloat(e.target.value))}
                    />
                </div>
                <div>
                    <label className="block text-sm font-medium mb-1">Max Tokens</label>
                    <input 
                        type="number" 
                        className="w-full bg-gray-800 border border-gray-700 rounded px-3 py-2 text-white"
                        value={config.maxTokens ?? 2048}
                        onChange={e => handleConfigChange('maxTokens', parseInt(e.target.value))}
                    />
                </div>
            </div>

            <div className="flex gap-2 mt-6">
                <button 
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded text-white"
                    onClick={handleSave}
                >
                    Save Configuration
                </button>
                <button 
                    className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded text-white flex items-center"
                    onClick={handleTestConnection}
                    disabled={isTesting}
                >
                    {isTesting ? 'Testing...' : 'Test Connection'}
                </button>
            </div>

            {testResult && (
                <div className={`mt-4 p-3 rounded text-sm ${testResult.success ? 'bg-green-900/50 text-green-200' : 'bg-red-900/50 text-red-200'}`}>
                    {testResult.success ? '✅ ' : '❌ '}{testResult.message}
                </div>
            )}
        </div>
    );
};
