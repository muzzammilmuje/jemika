import { EmbeddingProvider } from './EmbeddingTypes';
import { Logger } from '../../core/utils/Logger';

/**
 * Registry for embedding providers.
 * Plugins can register new providers here.
 */
export class EmbeddingProviderRegistry {
    private providers: Map<string, EmbeddingProvider> = new Map();
    private defaultProviderId: string | null = null;

    /**
     * Register a new embedding provider.
     */
    register(provider: EmbeddingProvider, isDefault: boolean = false): void {
        if (this.providers.has(provider.id)) {
            Logger.warn('EmbeddingProviderRegistry', `Overwriting existing provider: ${provider.id}`);
        }
        this.providers.set(provider.id, provider);
        
        if (isDefault || !this.defaultProviderId) {
            this.defaultProviderId = provider.id;
        }
        Logger.info('EmbeddingProviderRegistry', `Registered provider: ${provider.id}`);
    }

    /**
     * Unregister an embedding provider.
     */
    unregister(providerId: string): void {
        this.providers.delete(providerId);
        if (this.defaultProviderId === providerId) {
            const nextDefault = this.providers.keys().next().value;
            this.defaultProviderId = nextDefault || null;
        }
        Logger.info('EmbeddingProviderRegistry', `Unregistered provider: ${providerId}`);
    }

    /**
     * Get a provider by ID.
     */
    get(providerId: string): EmbeddingProvider | null {
        return this.providers.get(providerId) || null;
    }

    /**
     * List all registered providers.
     */
    list(): EmbeddingProvider[] {
        return Array.from(this.providers.values());
    }

    /**
     * Get the default provider.
     */
    default(): EmbeddingProvider | null {
        if (this.defaultProviderId) {
            return this.providers.get(this.defaultProviderId) || null;
        }
        return null;
    }
}

// Singleton instance
export const embeddingProviderRegistry = new EmbeddingProviderRegistry();
