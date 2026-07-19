import { AIProvider, ChatRequest, ChatResponse, ModelInfo, ProviderConfiguration, ProviderStatus } from './AIProvider';
import { AIStream, BaseAIStream } from '../AIStream';
import { AIHttpClient } from '../network/AIHttpClient';

export class OllamaProvider implements AIProvider {
    readonly id = 'ollama';
    readonly name = 'Ollama (Local)';
    private config: ProviderConfiguration = {};
    private status: ProviderStatus = 'Unavailable';

    async initialize(config: ProviderConfiguration): Promise<void> {
        this.config = {
            endpoint: 'http://localhost:11434/api',
            ...config
        };
        this.status = 'Available'; // Assuming local is available initially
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
        try {
            const response = await AIHttpClient.request(`${this.config.endpoint}/tags`, {
                method: 'GET',
                timeout: this.config.timeout || 10000
            });
            this.status = 'Available';
            
            return response.data.models.map((m: any) => ({
                id: m.name,
                name: m.name
            }));
        } catch (error) {
            this.status = 'Offline';
            throw error;
        }
    }

    async chat(request: ChatRequest): Promise<ChatResponse> {
        const response = await AIHttpClient.request(`${this.config.endpoint}/chat`, {
            method: 'POST',
            body: {
                model: request.model,
                messages: request.messages,
                stream: false,
                options: {
                    temperature: request.temperature ?? this.config.temperature ?? 0.7,
                    num_predict: request.maxTokens ?? this.config.maxTokens
                }
            },
            abortSignal: request.abortSignal,
            timeout: this.config.timeout || 60000
        });

        return {
            content: response.data.message?.content || '',
            provider: this.id,
            model: request.model,
            promptTokens: response.data.prompt_eval_count,
            completionTokens: response.data.eval_count,
            totalTokens: (response.data.prompt_eval_count || 0) + (response.data.eval_count || 0)
        };
    }

    async complete(prompt: string, model: string, options?: any): Promise<string> {
        const response = await AIHttpClient.request(`${this.config.endpoint}/generate`, {
            method: 'POST',
            body: {
                model,
                prompt,
                stream: false,
                options: {
                    temperature: this.config.temperature ?? 0.7,
                    num_predict: this.config.maxTokens,
                    ...options
                }
            },
            timeout: this.config.timeout || 60000
        });
        return response.data.response || '';
    }

    async stream(request: ChatRequest): Promise<AIStream> {
        const reader = await AIHttpClient.streamRequest(`${this.config.endpoint}/chat`, {
            method: 'POST',
            body: {
                model: request.model,
                messages: request.messages,
                stream: true,
                options: {
                    temperature: request.temperature ?? this.config.temperature ?? 0.7,
                    num_predict: request.maxTokens ?? this.config.maxTokens
                }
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
                        try {
                            const data = JSON.parse(line);
                            if (data.message?.content) {
                                aiStream.push({ text: data.message.content, isDone: false, provider: this.id, model: request.model });
                            }
                            if (data.done) {
                                aiStream.push({ text: '', isDone: true, provider: this.id, model: request.model });
                                return;
                            }
                        } catch (e) {
                            // ignore partial JSON parse errors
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
            return { success: true, message: 'Ollama is running and reachable' };
        } catch (error: any) {
            return { success: false, message: 'Could not connect to Ollama: ' + error.message };
        }
    }
}
