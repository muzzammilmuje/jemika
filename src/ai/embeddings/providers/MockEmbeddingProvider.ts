import { EmbeddingProvider } from '../EmbeddingTypes';

/**
 * Deterministic mock embedding provider for testing.
 * Generates consistent vectors from text content using a simple hash-based seed.
 */
export class MockEmbeddingProvider implements EmbeddingProvider {
    readonly id = 'mock-embedding';
    readonly name = 'Mock Embedding Provider';
    readonly dimensions: number;

    private latencyMs: number;

    constructor(dimensions: number = 384, latencyMs: number = 10) {
        this.dimensions = dimensions;
        this.latencyMs = latencyMs;
    }

    async embed(text: string): Promise<number[]> {
        await this.simulateLatency();
        return this.generateVector(text);
    }

    async embedBatch(texts: string[]): Promise<number[][]> {
        await this.simulateLatency();
        return texts.map(text => this.generateVector(text));
    }

    /**
     * Deterministic vector generation from text.
     * Same input always produces the same output.
     */
    private generateVector(text: string): number[] {
        const seed = this.hashCode(text);
        const vector: number[] = new Array(this.dimensions);
        for (let i = 0; i < this.dimensions; i++) {
            // Simple pseudo-random based on seed + dimension index
            const x = Math.sin(seed + i * 0.1) * 10000;
            vector[i] = x - Math.floor(x); // Fractional part → [0, 1)
        }
        // Normalize to unit vector
        const magnitude = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
        if (magnitude > 0) {
            for (let i = 0; i < this.dimensions; i++) {
                vector[i] /= magnitude;
            }
        }
        return vector;
    }

    private hashCode(str: string): number {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash |= 0; // Convert to 32bit integer
        }
        return hash;
    }

    private async simulateLatency(): Promise<void> {
        if (this.latencyMs > 0) {
            await new Promise(resolve => setTimeout(resolve, this.latencyMs));
        }
    }
}
