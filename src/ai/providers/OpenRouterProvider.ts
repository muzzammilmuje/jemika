import { AIProvider, ChatRequest, ChatResponse, ModelInfo, ProviderConfiguration, ProviderStatus } from './AIProvider';
import { AIStream, BaseAIStream } from '../AIStream';
import { AIHttpClient } from '../network/AIHttpClient';

export class OpenRouterProvider implements AIProvider {
    readonly id = 'openrouter';
    readonly name = 'OpenRouter';
    private config: ProviderConfiguration = {};
    private status: ProviderStatus = 'Unavailable';

    async initialize(config: ProviderConfiguration): Promise<void> {
        this.config = {
            endpoint: 'https://openrouter.ai/api/v1',
            ...config
        };
        this.status = this.config.apiKey ? 'Available' : 'Unavailable';
    }

    async dispose(): Promise<void> {
        this.status = 'Unavailable';
    }

    getStatus(): ProviderStatus {
        return this.status;
    }

    getCapabilities(): string[] {
        return ['Chat', 'Completion', 'Streaming'];
    }

    supports(feature: string): boolean {
        return this.getCapabilities().includes(feature);
    }

    async listModels(): Promise<ModelInfo[]> {
        if (!this.config.apiKey) throw new Error('OpenRouter API key missing');
        
        try {
            const response = await AIHttpClient.request(`${this.config.endpoint}/models`, {
                method: 'GET',
                headers: { 
                    'Authorization': `Bearer ${this.config.apiKey}`,
                    'HTTP-Referer': 'https://zeevault.local',
                    'X-Title': 'ZeeVault'
                },
                timeout: this.config.timeout || 10000
            });
            this.status = 'Available';
            
            return response.data.data.map((m: any) => ({
                id: m.id,
                name: m.name || m.id
            }));
        } catch (error) {
            this.status = 'Error';
            throw error;
        }
    }

    async chat(request: ChatRequest): Promise<ChatResponse> {
        if (!this.config.apiKey) throw new Error('OpenRouter API key missing');

        const response = await AIHttpClient.request(`${this.config.endpoint}/chat/completions`, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${this.config.apiKey}`,
                'HTTP-Referer': 'https://zeevault.local',
                'X-Title': 'ZeeVault'
            },
            body: {
                model: request.model,
                messages: request.messages,
                temperature: request.temperature ?? this.config.temperature ?? 0.7,
                max_tokens: request.maxTokens ?? this.config.maxTokens,
                stream: false
            },
            abortSignal: request.abortSignal,
            timeout: this.config.timeout || 60000
        });

        const choice = response.data.choices?.[0];
        return {
            content: choice?.message?.content || '',
            provider: this.id,
            model: request.model,
            promptTokens: response.data.usage?.prompt_tokens,
            completionTokens: response.data.usage?.completion_tokens,
            totalTokens: response.data.usage?.total_tokens
        };
    }

    async complete(prompt: string, model: string, options?: any): Promise<string> {
        const response = await this.chat({
            model,
            messages: [{ role: 'user', content: prompt }],
            ...options
        });
        return response.content;
    }

    async stream(request: ChatRequest): Promise<AIStream> {
        if (!this.config.apiKey) throw new Error('OpenRouter API key missing');

        const reader = await AIHttpClient.streamRequest(`${this.config.endpoint}/chat/completions`, {
            method: 'POST',
            headers: { 
                'Authorization': `Bearer ${this.config.apiKey}`,
                'HTTP-Referer': 'https://zeevault.local',
                'X-Title': 'ZeeVault'
            },
            body: {
                model: request.model,
                messages: request.messages,
                temperature: request.temperature ?? this.config.temperature ?? 0.7,
                max_tokens: request.maxTokens ?? this.config.maxTokens,
                stream: true
            },
            abortSignal: request.abortSignal,
            timeout: this.config.timeout || 60000
        });

        const aiStream = new BaseAIStream(reader);
        
        (async () => {
            const decoder = new TextDecoder();
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                        aiStream.push({ text: '', isDone: true, provider: this.id, model: request.model });
                        break;
                    }
                    
                    const chunk = decoder.decode(value, { stream: true });
                    const lines = chunk.split('\n').filter(line => line.trim() !== '');
                    for (const line of lines) {
                        if (line === 'data: [DONE]') {
                            aiStream.push({ text: '', isDone: true, provider: this.id, model: request.model });
                            return;
                        }
                        if (line.startsWith('data: ')) {
                            try {
                                const data = JSON.parse(line.slice(6));
                                const text = data.choices[0]?.delta?.content || '';
                                if (text) {
                                    aiStream.push({ text, isDone: false, provider: this.id, model: request.model });
                                }
                            } catch (e) {
                                // Ignore parse errors for incomplete chunks
                            }
                        }
                    }
                }
            } catch (error) {
                aiStream.cancel();
            }
        })();

        return aiStream;
    }

    async testConnection(): Promise<{ success: boolean; message?: string }> {
        try {
            await this.listModels();
            return { success: true, message: 'Connection successful' };
        } catch (error: any) {
            return { success: false, message: error.message };
        }
    }
}
