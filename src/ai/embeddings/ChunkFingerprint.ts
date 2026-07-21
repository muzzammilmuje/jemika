import { DocumentChunk } from '../../research/DocumentModel';
import { ChunkFingerprintData } from './EmbeddingTypes';

/**
 * Compute a SHA-256 fingerprint for a chunk + model + parser version combo.
 * Uses the Web Crypto API (SubtleCrypto) — no extra dependencies.
 */
export async function computeFingerprint(
    chunk: DocumentChunk,
    parserVersion: string,
    embeddingModel: string
): Promise<ChunkFingerprintData> {
    const payload = `${chunk.text}|${parserVersion}|${embeddingModel}`;
    const hash = await sha256(payload);
    return {
        chunkId: chunk.id,
        hash,
        parserVersion,
        embeddingModel,
    };
}

/**
 * Compare two fingerprints for equality.
 */
export function fingerprintsMatch(
    a: ChunkFingerprintData,
    b: ChunkFingerprintData
): boolean {
    return (
        a.chunkId === b.chunkId &&
        a.hash === b.hash &&
        a.parserVersion === b.parserVersion &&
        a.embeddingModel === b.embeddingModel
    );
}

/**
 * SHA-256 hash using Web Crypto API.
 */
async function sha256(input: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = new Uint8Array(hashBuffer);
    return Array.from(hashArray)
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
}
