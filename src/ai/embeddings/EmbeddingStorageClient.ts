import { invoke } from '@tauri-apps/api/core';
import { EmbeddingRecord } from './EmbeddingTypes';
import { Logger } from '../../core/utils/Logger';

/**
 * Frontend adapter over Tauri IPC commands for embedding storage.
 * Abstracts all SQLite access — UI code never touches the database directly.
 */
export class EmbeddingStorageClient {
    /**
     * Store (upsert) an embedding record.
     */
    async store(record: EmbeddingRecord): Promise<void> {
        try {
            await invoke('embedding.store', { record });
        } catch (error) {
            Logger.error('EmbeddingStorageClient', 'Failed to store embedding', error);
            throw error;
        }
    }

    /**
     * Retrieve an embedding by chunk_id and model.
     */
    async get(chunkId: string, model: string): Promise<EmbeddingRecord | null> {
        try {
            return await invoke<EmbeddingRecord | null>('embedding.get', {
                chunkId,
                model,
            });
        } catch (error) {
            Logger.error('EmbeddingStorageClient', 'Failed to get embedding', error);
            throw error;
        }
    }

    /**
     * Retrieve all embeddings for a document path.
     */
    async getByDocument(documentPath: string): Promise<EmbeddingRecord[]> {
        try {
            return await invoke<EmbeddingRecord[]>('embedding.getByDocument', {
                documentPath,
            });
        } catch (error) {
            Logger.error('EmbeddingStorageClient', 'Failed to get embeddings by document', error);
            throw error;
        }
    }

    /**
     * Delete all embeddings for a chunk_id.
     */
    async delete(chunkId: string): Promise<number> {
        try {
            return await invoke<number>('embedding.delete', { chunkId });
        } catch (error) {
            Logger.error('EmbeddingStorageClient', 'Failed to delete embedding', error);
            throw error;
        }
    }

    /**
     * Delete all embeddings for a document path.
     */
    async deleteByDocument(documentPath: string): Promise<number> {
        try {
            return await invoke<number>('embedding.deleteByDocument', {
                documentPath,
            });
        } catch (error) {
            Logger.error('EmbeddingStorageClient', 'Failed to delete embeddings by document', error);
            throw error;
        }
    }
}
