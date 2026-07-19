export interface AIStreamChunk {
    text: string;
    isDone: boolean;
    provider?: string;
    model?: string;
}

export type AIStreamCallback = (chunk: AIStreamChunk) => void;

export interface AIStream {
    next(): Promise<AIStreamChunk>;
    cancel(): void;
    done(): boolean;
    onToken(callback: AIStreamCallback): void;
}

export class BaseAIStream implements AIStream {
    private isCancelled = false;
    private isFinished = false;
    private callbacks: AIStreamCallback[] = [];
    private chunks: AIStreamChunk[] = [];
    private resolveNext: ((chunk: AIStreamChunk) => void) | null = null;
    
    constructor(private reader?: ReadableStreamDefaultReader<any>) {}

    async next(): Promise<AIStreamChunk> {
        if (this.chunks.length > 0) {
            return this.chunks.shift()!;
        }
        if (this.isFinished || this.isCancelled) {
            return { text: '', isDone: true };
        }
        return new Promise<AIStreamChunk>((resolve) => {
            this.resolveNext = resolve;
        });
    }

    cancel(): void {
        this.isCancelled = true;
        this.isFinished = true;
        if (this.reader) {
            this.reader.cancel().catch(console.error);
        }
        if (this.resolveNext) {
            this.resolveNext({ text: '', isDone: true });
            this.resolveNext = null;
        }
    }

    done(): boolean {
        return this.isFinished;
    }

    onToken(callback: AIStreamCallback): void {
        this.callbacks.push(callback);
    }

    // Providers call this to push chunks into the stream
    push(chunk: AIStreamChunk) {
        if (this.isCancelled) return;
        
        if (chunk.isDone) {
            this.isFinished = true;
        }

        this.callbacks.forEach(cb => cb(chunk));
        
        if (this.resolveNext) {
            this.resolveNext(chunk);
            this.resolveNext = null;
        } else {
            this.chunks.push(chunk);
        }
    }
}
