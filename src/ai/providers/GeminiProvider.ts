import { AIProvider, ChatRequest, ChatResponse, ModelInfo, ProviderConfiguration, ProviderStatus } from './AIProvider';
import { AIStream, BaseAIStream } from '../AIStream';
import { AIHttpClient } from '../network/AIHttpClient';

export class GeminiProvider implements AIProvider {
    readonly id = 'gemini';
    readonly name = 'Google Gemini';
    private config: ProviderConfiguration = {};
    private status: ProviderStatus = 'Unavailable';

    async initialize(config: ProviderConfiguration): Promise<void> {
        this.config = {
            endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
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
        if (!this.config.apiKey) throw new Error('Gemini API key missing');
        
        try {
            const response = await AIHttpClient.request(`https://generativelanguage.googleapis.com/v1beta/models?key=${this.config.apiKey}`, {
                method: 'GET',
                timeout: this.config.timeout || 10000
            });
            this.status = 'Available';
            
            return response.data.models
                .filter((m: any) => m.name.includes('gemini'))
                .map((m: any) => ({
                    id: m.name.replace('models/', ''),
                    name: m.displayName || m.name
                }));
        } catch (error) {
            this.status = 'Error';
            throw error;
        }
    }

    private formatMessages(messages: any[]) {
        return messages.map(msg => ({
            role: msg.role === 'assistant' ? 'model' : msg.role,
            parts: [{ text: msg.content }]
        }));
    }

    async chat(request: ChatRequest): Promise<ChatResponse> {
        if (!this.config.apiKey) throw new Error('Gemini API key missing');

        const response = await AIHttpClient.request(`${this.config.endpoint}/${request.model}:generateContent?key=${this.config.apiKey}`, {
            method: 'POST',
            body: {
                contents: this.formatMessages(request.messages),
                generationConfig: {
                    temperature: request.temperature ?? this.config.temperature ?? 0.7,
                    maxOutputTokens: request.maxTokens ?? this.config.maxTokens
                }
            },
            abortSignal: request.abortSignal,
            timeout: this.config.timeout || 30000
        });

        const content = response.data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        
        return {
            content,
            provider: this.id,
            model: request.model,
            promptTokens: response.data.usageMetadata?.promptTokenCount,
            completionTokens: response.data.usageMetadata?.candidatesTokenCount,
            totalTokens: response.data.usageMetadata?.totalTokenCount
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
        if (!this.config.apiKey) throw new Error('Gemini API key missing');

        const reader = await AIHttpClient.streamRequest(`${this.config.endpoint}/${request.model}:streamGenerateContent?key=${this.config.apiKey}&alt=sse`, {
            method: 'POST',
            body: {
                contents: this.formatMessages(request.messages),
                generationConfig: {
                    temperature: request.temperature ?? this.config.temperature ?? 0.7,
                    maxOutputTokens: request.maxTokens ?? this.config.maxTokens
                }
            },
            abortSignal: request.abortSignal,
            timeout: this.config.timeout || 30000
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
                        if (line.startsWith('data: ')) {
                            try {
                                const data = JSON.parse(line.slice(6));
                                const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
                                if (text) {
                                    aiStream.push({ text, isDone: false, provider: this.id, model: request.model });
                                }
                            } catch (e) {
                                // ignore partial JSON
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
