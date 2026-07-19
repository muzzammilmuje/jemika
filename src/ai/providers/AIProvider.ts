import { AIStream } from '../AIStream';

export interface ModelInfo {
    id: string;
    name: string;
    contextWindow?: number;
    maxTokens?: number;
}

export type Role = 'system' | 'user' | 'assistant';

export interface ChatMessage {
    role: Role;
    content: string;
}

export interface ChatRequest {
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    maxTokens?: number;
    abortSignal?: AbortSignal;
}

export interface ChatResponse {
    content: string;
    provider: string;
    model: string;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
}

export type ProviderStatus = 'Available' | 'Unavailable' | 'Authenticating' | 'Offline' | 'Error';

export interface ProviderConfiguration {
    endpoint?: string;
    apiKey?: string;
    model?: string;
    timeout?: number;
    temperature?: number;
    maxTokens?: number;
    [key: string]: any;
}

export interface AIProvider {
    readonly id: string;
    readonly name: string;
    
    initialize(config: ProviderConfiguration): Promise<void>;
    dispose(): Promise<void>;
    
    getStatus(): ProviderStatus;
    getCapabilities(): string[];
    supports(feature: string): boolean;
    
    listModels(): Promise<ModelInfo[]>;
    
    chat(request: ChatRequest): Promise<ChatResponse>;
    complete(prompt: string, model: string, options?: any): Promise<string>;
    stream(request: ChatRequest): Promise<AIStream>;
    
    testConnection(): Promise<{ success: boolean; message?: string }>;
    
    countTokens?(text: string, model?: string): Promise<number>;
    estimateCost?(request: ChatRequest): Promise<number>;
}
