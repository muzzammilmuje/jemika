import { DocumentChunk, DocumentModel } from '../../research/DocumentModel';
import { EventBus } from '../../core/events/EventBus';
import { taskScheduler } from '../../core/tasks/TaskScheduler';
import { TaskPriority } from '../../core/tasks/TaskPriority';
import { EMBEDDING_CONFIG } from './EmbeddingSettings';
import { Logger } from '../../core/utils/Logger';
import { EmbeddingStorageClient } from './EmbeddingStorageClient';
import { computeFingerprint } from './ChunkFingerprint';
import { embeddingProviderRegistry } from './EmbeddingProviderRegistry';
import { EmbeddingJob } from './EmbeddingJob';
import {
    EmbeddingProvider,
    EmbeddingRecord,
    EmbeddingStatus,
    EmbeddingEventPayload,
    vectorToBase64,
} from './EmbeddingTypes';

/**
 * Central orchestrator for the embedding pipeline.
 */
export class EmbeddingService {
    private storage: EmbeddingStorageClient;
    private activeProviderId: string | null = null;
    
    private status: EmbeddingStatus = {
        isProcessing: false,
        activeProvider: null,
        pendingChunks: 0,
        completedChunks: 0,
        errorCount: 0,
    };

    constructor(storage?: EmbeddingStorageClient) {
        this.storage = storage || new EmbeddingStorageClient();
    }

    // ── Provider Management ────────────────────────────────────────────────

    setActiveProvider(id: string): void {
        const provider = embeddingProviderRegistry.get(id);
        if (provider) {
            this.activeProviderId = id;
            this.status.activeProvider = id;
            Logger.info('EmbeddingService', `Active provider set to: ${id}`);
        } else {
            Logger.warn('EmbeddingService', `Attempted to set unknown provider: ${id}`);
        }
    }

    getActiveProvider(): EmbeddingProvider | null {
        if (this.activeProviderId) {
            return embeddingProviderRegistry.get(this.activeProviderId);
        }
        return embeddingProviderRegistry.default();
    }

    // ── Document Embedding (Job Queueing) ──────────────────────────────────

    /**
     * Queue all chunks in a document into the TaskScheduler.
     */
    async embedDocument(
        document: DocumentModel,
        chunks: DocumentChunk[],
        documentPath: string
    ): Promise<void> {
        const provider = this.getActiveProvider();
        if (!provider) {
            Logger.warn('EmbeddingService', 'No active provider, skipping document embedding');
            return;
        }

        const autoGenerate = EMBEDDING_CONFIG.autoGenerate;
        if (autoGenerate === false) {
            Logger.debug('EmbeddingService', 'Auto-generate disabled, skipping');
            return;
        }

        this.status.pendingChunks += chunks.length;
        this.status.isProcessing = true;

        for (const chunk of chunks) {
            const fingerprint = await computeFingerprint(chunk, document.parserVersion, provider.id);
            
            const job: EmbeddingJob = {
                chunk,
                provider,
                fingerprint,
                priority: TaskPriority.AI_PROCESSING,
                documentPath,
                parserVersion: document.parserVersion,
            };

            const taskId = `embed-${chunk.id}-${provider.id}-${Date.now()}`;
            
            EventBus.emit({
                type: 'embedding:queued',
                path: documentPath,
                data: {
                    chunkId: chunk.id,
                    provider: provider.id,
                }
            });

            // Schedule individual chunk jobs
            taskScheduler.schedule(
                taskId,
                job.priority,
                async (signal: AbortSignal, yieldControl: () => Promise<void>) => {
                    if (signal.aborted) {
                        this.handleJobCancelled(job);
                        return;
                    }
                    await this.executeJob(job, yieldControl);
                }
            ).catch(err => {
                Logger.error('EmbeddingService', `Task scheduling failed for ${taskId}`, err);
            });
        }
    }

    /**
     * Public API for single chunk, but typically we queue it as a job.
     * We wrap executeJob for direct callers.
     */
    async embedChunk(
        chunk: DocumentChunk,
        documentPath: string,
        parserVersion: string
    ): Promise<number[] | null> {
        const provider = this.getActiveProvider();
        if (!provider) return null;

        const fingerprint = await computeFingerprint(chunk, parserVersion, provider.id);
        const job: EmbeddingJob = {
            chunk,
            provider,
            fingerprint,
            priority: TaskPriority.AI_PROCESSING,
            documentPath,
            parserVersion,
        };

        return await this.executeJob(job, async () => {});
    }

    // ── Internal Job Execution ──────────────────────────────────────────────

    private async executeJob(job: EmbeddingJob, yieldControl: () => Promise<void>): Promise<number[] | null> {
        const { chunk, provider, fingerprint, documentPath } = job;
        
        // 1. Check cache
        try {
            const existing = await this.storage.get(chunk.id, provider.id);
            if (existing && existing.fingerprint === fingerprint.hash) {
                Logger.debug('EmbeddingService', `Cache hit for chunk ${chunk.id}`);
                this.updateProgress();
                return null; // Already exists
            }
        } catch {
            // Storage might fail if IPC isn't up, proceed
        }

        // 2. Execute Provider
        const startTime = performance.now();
        const payload: EmbeddingEventPayload = {
            chunkId: chunk.id,
            provider: provider.id,
        };

        EventBus.emit({
            type: 'embedding:started',
            path: documentPath,
            data: payload,
        });

        // Yield before heavy work if needed
        await yieldControl();

        try {
            // Note: In Sprint 24 we process chunks 1 by 1 from the scheduler. 
            // embedBatch would be used if the scheduler grouped jobs.
            const vector = await provider.embed(chunk.text);
            const duration = performance.now() - startTime;

            // 3. Store result
            const record: EmbeddingRecord = {
                id: `${chunk.id}:${provider.id}`,
                chunk_id: chunk.id,
                document_path: documentPath,
                model: provider.id,
                dimension: provider.dimensions,
                vector_b64: vectorToBase64(vector),
                fingerprint: fingerprint.hash,
                created_at: Date.now(),
            };

            await this.storage.store(record);

            this.status.completedChunks++;
            this.updateProgress();

            EventBus.emit({
                type: 'embedding:completed',
                path: documentPath,
                data: { ...payload, duration },
            });

            return vector;
        } catch (error: any) {
            this.status.errorCount++;
            this.updateProgress();

            EventBus.emit({
                type: 'embedding:error',
                path: documentPath,
                data: { ...payload, error: error.message },
            });

            Logger.error('EmbeddingService', `Failed to embed chunk ${chunk.id}`, error);
            return null;
        }
    }

    private handleJobCancelled(job: EmbeddingJob) {
        this.updateProgress();
        EventBus.emit({
            type: 'embedding:cancelled',
            path: job.documentPath,
            data: {
                chunkId: job.chunk.id,
                provider: job.provider.id,
            }
        });
    }

    private updateProgress() {
        this.status.pendingChunks = Math.max(0, this.status.pendingChunks - 1);
        if (this.status.pendingChunks === 0) {
            this.status.isProcessing = false;
        }
    }

    // ── Invalidation ──────────────────────────────────────────────────────

    async invalidateChunk(chunkId: string): Promise<void> {
        try {
            await this.storage.delete(chunkId);
            Logger.info('EmbeddingService', `Invalidated chunk: ${chunkId}`);
        } catch (error) {
            Logger.error('EmbeddingService', `Failed to invalidate chunk ${chunkId}`, error);
        }
    }

    async invalidateDocument(documentPath: string): Promise<void> {
        try {
            await this.storage.deleteByDocument(documentPath);
            Logger.info('EmbeddingService', `Invalidated document: ${documentPath}`);
        } catch (error) {
            Logger.error('EmbeddingService', `Failed to invalidate document ${documentPath}`, error);
        }
    }

    // ── Status ────────────────────────────────────────────────────────────

    getStatus(): EmbeddingStatus {
        return { ...this.status };
    }
}

export const embeddingService = new EmbeddingService();
