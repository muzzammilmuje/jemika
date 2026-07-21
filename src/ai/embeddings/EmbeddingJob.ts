import { DocumentChunk } from '../../research/DocumentModel';
import { EmbeddingProvider, ChunkFingerprintData } from './EmbeddingTypes';
import { TaskPriority } from '../../core/tasks/TaskPriority';

export interface EmbeddingJob {
    chunk: DocumentChunk;
    provider: EmbeddingProvider;
    fingerprint: ChunkFingerprintData;
    priority: TaskPriority;
    documentPath: string;
    parserVersion: string;
}
