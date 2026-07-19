import { ProviderRegistry, providerRegistry } from './ProviderRegistry';
import { AIProvider, ChatRequest, ChatResponse, ModelInfo, ProviderStatus } from './providers/AIProvider';
import { AIStream } from './AIStream';
import { pluginEventBus } from '../plugins/PluginEventBus';

export class AIManager {
    private activeProviderId: string | null = null;
    private activeModelId: string | null = null;
    
    constructor(private registry: ProviderRegistry = providerRegistry) {}

    async setActiveProvider(providerId: string): Promise<void> {
        const provider = this.registry.getProvider(providerId);
        if (!provider) {
            throw new Error(`Provider ${providerId} not found`);
        }
        this.activeProviderId = providerId;
        pluginEventBus.emit('ai:provider-changed', { providerId });
        
        // Automatically list models to test/cache connection if we have config
        try {
            await this.listModels();
        } catch (e) {
            // It's okay if this fails (e.g. no api key yet)
        }
    }

    getActiveProviderId(): string | null {
        return this.activeProviderId;
    }

    setActiveModel(modelId: string): void {
        this.activeModelId = modelId;
        pluginEventBus.emit('ai:model-changed', { modelId });
    }

    getActiveModelId(): string | null {
        return this.activeModelId;
    }
    
    // Capability Detection
    getCapabilities(): string[] {
        const provider = this.getActiveProvider();
        if (!provider) return [];
        return provider.getCapabilities();
    }
    
    supports(feature: string): boolean {
        const provider = this.getActiveProvider();
        if (!provider) return false;
        return provider.supports(feature);
    }
    
    getProviderStatus(): ProviderStatus {
        if (!this.activeProviderId) return 'Unavailable';
        return this.registry.getProviderStatus(this.activeProviderId);
    }

    async listModels(): Promise<ModelInfo[]> {
        const provider = this.getActiveProvider();
        if (!provider) return [];
        
        // Ensure provider is initialized with current config
        const config = await this.registry.getConfiguration(provider.id);
        await provider.initialize(config);
        
        return provider.listModels();
    }

    async chat(request: Omit<ChatRequest, 'model'> & { model?: string }): Promise<ChatResponse> {
        const provider = this.getActiveProvider();
        if (!provider) throw new Error('No active AI provider selected');

        const model = request.model || this.activeModelId;
        if (!model) throw new Error('No active model selected');

        const fullRequest: ChatRequest = { ...request, model };

        pluginEventBus.emit('ai:request-started', { providerId: provider.id, model });
        const startTime = performance.now();

        try {
            const config = await this.registry.getConfiguration(provider.id);
            await provider.initialize(config);
            
            const response = await provider.chat(fullRequest);
            
            const duration = performance.now() - startTime;
            pluginEventBus.emit('ai:request-finished', { 
                providerId: provider.id, 
                model, 
                duration,
                tokens: response.totalTokens
            });
            
            return response;
        } catch (error: any) {
            pluginEventBus.emit('ai:request-failed', { providerId: provider.id, model, error: error.message });
            throw error;
        }
    }

    async complete(prompt: string, options?: any): Promise<string> {
        const provider = this.getActiveProvider();
        if (!provider) throw new Error('No active AI provider selected');

        const model = this.activeModelId;
        if (!model) throw new Error('No active model selected');

        pluginEventBus.emit('ai:request-started', { providerId: provider.id, model });
        
        try {
            const config = await this.registry.getConfiguration(provider.id);
            await provider.initialize(config);
            
            const response = await provider.complete(prompt, model, options);
            pluginEventBus.emit('ai:request-finished', { providerId: provider.id, model });
            return response;
        } catch (error: any) {
            pluginEventBus.emit('ai:request-failed', { providerId: provider.id, model, error: error.message });
            throw error;
        }
    }

    async stream(request: Omit<ChatRequest, 'model'> & { model?: string }): Promise<AIStream> {
        const provider = this.getActiveProvider();
        if (!provider) throw new Error('No active AI provider selected');

        const model = request.model || this.activeModelId;
        if (!model) throw new Error('No active model selected');

        const fullRequest: ChatRequest = { ...request, model };

        pluginEventBus.emit('ai:stream-started', { providerId: provider.id, model });
        
        try {
            const config = await this.registry.getConfiguration(provider.id);
            await provider.initialize(config);
            
            const stream = await provider.stream(fullRequest);
            
            // Wrap the cancel to emit event
            const originalCancel = stream.cancel.bind(stream);
            stream.cancel = () => {
                pluginEventBus.emit('ai:stream-cancelled', { providerId: provider.id, model });
                originalCancel();
            };
            
            return stream;
        } catch (error: any) {
            pluginEventBus.emit('ai:request-failed', { providerId: provider.id, model, error: error.message });
            throw error;
        }
    }

    async countTokens(text: string): Promise<number> {
        const provider = this.getActiveProvider();
        if (provider && provider.countTokens) {
            return provider.countTokens(text, this.activeModelId || undefined);
        }
        // Fallback or rough estimation
        return Math.ceil(text.length / 4);
    }
    
    async estimateCost(request: Omit<ChatRequest, 'model'> & { model?: string }): Promise<number> {
        const provider = this.getActiveProvider();
        if (provider && provider.estimateCost) {
            const model = request.model || this.activeModelId;
            if (model) {
                return provider.estimateCost({ ...request, model });
            }
        }
        return 0;
    }

    private getActiveProvider(): AIProvider | undefined {
        if (!this.activeProviderId) return undefined;
        return this.registry.getProvider(this.activeProviderId);
    }
}

export const aiManager = new AIManager();
