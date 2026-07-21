

// ── Serialization version ───────────────────────────────────────────────────
export const EMBEDDING_SCHEMA_VERSION = 1;

// ── Provider Interface ──────────────────────────────────────────────────────
export interface EmbeddingProvider {
    readonly id: string;
    readonly name: string;
    readonly dimensions: number;

    embed(text: string): Promise<number[]>;
    embedBatch(texts: string[]): Promise<number[][]>;
}

// ── Fingerprinting ──────────────────────────────────────────────────────────
export interface ChunkFingerprintData {
    chunkId: string;
    hash: string;
    parserVersion: string;
    embeddingModel: string;
}

// ── Storage Records ─────────────────────────────────────────────────────────
export interface EmbeddingRecord {
    id: string;
    chunk_id: string;
    document_path: string;
    model: string;
    dimension: number;
    vector_b64: string;
    fingerprint: string;
    created_at: number;
}

// ── Serialization Envelope ──────────────────────────────────────────────────
export interface SerializedEmbedding {
    __version: number;
    model: string;
    dimension: number;
    vector: number[];
}

// ── Status Tracking ─────────────────────────────────────────────────────────
export interface EmbeddingStatus {
    isProcessing: boolean;
    activeProvider: string | null;
    pendingChunks: number;
    completedChunks: number;
    errorCount: number;
}

// ── Event Payloads ──────────────────────────────────────────────────────────
export interface EmbeddingEventPayload {
    chunkId: string;
    provider: string;
    duration?: number;
    error?: string;
}

// ── Utility: encode/decode f32 vectors to/from Base64 ───────────────────────
export function vectorToBase64(vector: number[]): string {
    const buffer = new Float32Array(vector).buffer;
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

export function base64ToVector(b64: string, dimension: number): number[] {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    const floats = new Float32Array(bytes.buffer);
    return Array.from(floats.slice(0, dimension));
}
