import { AIProvider, ProviderConfiguration, ProviderStatus } from './providers/AIProvider';
import { credentialStorage } from './credentials/LocalCredentialStorage'; // using the singleton
import { pluginEventBus } from '../plugins/PluginEventBus';

export class ProviderRegistry {
    private providers: Map<string, AIProvider> = new Map();
    private configurations: Map<string, ProviderConfiguration> = new Map();

    registerProvider(provider: AIProvider) {
        this.providers.set(provider.id, provider);
        pluginEventBus.emit('ai:provider-registered', { providerId: provider.id });
    }

    getProvider(id: string): AIProvider | undefined {
        return this.providers.get(id);
    }

    getProviders(): AIProvider[] {
        return Array.from(this.providers.values());
    }

    getProviderStatus(id: string): ProviderStatus {
        const provider = this.providers.get(id);
        return provider ? provider.getStatus() : 'Unavailable';
    }

    async setConfiguration(providerId: string, config: ProviderConfiguration): Promise<void> {
        // Save sensitive config like apiKey to CredentialStorage, 
        // non-sensitive to configurations map (or both, just keep it out of global config)
        if (config.apiKey) {
            await credentialStorage.set(`provider_${providerId}_key`, config.apiKey);
        }
        
        // Store configuration separately from provider implementation state
        const existing = this.configurations.get(providerId) || {};
        this.configurations.set(providerId, { ...existing, ...config });
    }

    async getConfiguration(providerId: string): Promise<ProviderConfiguration> {
        const config = this.configurations.get(providerId) || {};
        
        // Hydrate API key if needed
        const key = await credentialStorage.get(`provider_${providerId}_key`);
        if (key) {
            return { ...config, apiKey: key };
        }
        return config;
    }

    async removeConfiguration(providerId: string): Promise<void> {
        await credentialStorage.delete(`provider_${providerId}_key`);
        this.configurations.delete(providerId);
    }
}

export const providerRegistry = new ProviderRegistry();
