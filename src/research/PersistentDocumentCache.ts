import { invoke } from '@tauri-apps/api/core';
import { DocumentCacheProvider } from './DocumentCacheProvider';
import { DocumentModel, DocumentChunk, DocumentId } from './DocumentModel';
import { Logger } from '../core/utils/Logger';

export interface CachePayload<T> {
    data: T;
    fingerprint: string;
    parserVersion: string;
    schemaVersion: number;
}

export class PersistentDocumentCache implements DocumentCacheProvider {
    
    // We assume the backend handles the `.zeevault/cache/` path resolution
    

    public async getDocument(id: DocumentId, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<DocumentModel | null> {
        try {
            const raw = await invoke<string>('vault.cache_get_document', { id });
            if (!raw) return null;
            const payload = JSON.parse(raw) as CachePayload<DocumentModel>;
            
            if (payload.fingerprint !== fingerprint || payload.parserVersion !== parserVersion || payload.schemaVersion !== schemaVersion) {
                Logger.info('PersistentDocumentCache', `Cache invalidated for document ${id} due to version/fingerprint mismatch`);
                await this.invalidateDocument(id);
                return null;
            }
            return payload.data;
        } catch (error) {
            Logger.debug('PersistentDocumentCache', `Cache miss or error for document ${id}`, error);
            return null;
        }
    }

    public async saveDocument(document: DocumentModel, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<void> {
        try {
            const payload: CachePayload<DocumentModel> = { data: document, fingerprint, parserVersion, schemaVersion };
            await invoke('vault.cache_set_document', { id: document.id, data: JSON.stringify(payload) });
        } catch (error) {
            Logger.error('PersistentDocumentCache', `Failed to save document ${document.id} to cache`, error);
        }
    }

    public async getChunks(documentId: DocumentId, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<DocumentChunk[]> {
        try {
            const raw = await invoke<string>('vault.cache_get_chunks', { id: documentId });
            if (!raw) return [];
            const payload = JSON.parse(raw) as CachePayload<DocumentChunk[]>;
            
            if (payload.fingerprint !== fingerprint || payload.parserVersion !== parserVersion || payload.schemaVersion !== schemaVersion) {
                return [];
            }
            return payload.data;
        } catch (error) {
            Logger.debug('PersistentDocumentCache', `Cache miss or error for chunks of document ${documentId}`, error);
            return [];
        }
    }

    public async saveChunks(documentId: DocumentId, chunks: DocumentChunk[], fingerprint: string, parserVersion: string, schemaVersion: number): Promise<void> {
        try {
            const payload: CachePayload<DocumentChunk[]> = { data: chunks, fingerprint, parserVersion, schemaVersion };
            await invoke('vault.cache_set_chunks', { id: documentId, data: JSON.stringify(payload) });
        } catch (error) {
            Logger.error('PersistentDocumentCache', `Failed to save chunks for document ${documentId} to cache`, error);
        }
    }

    public async invalidateDocument(id: DocumentId): Promise<void> {
        try {
            await invoke('vault.cache_invalidate_document', { id });
        } catch (error) {
            Logger.error('PersistentDocumentCache', `Failed to invalidate document ${id} from cache`, error);
        }
    }

    public async invalidateByParserVersion(version: string): Promise<void> {
        try {
            await invoke('vault.cache_invalidate_by_version', { version });
        } catch (error) {
            Logger.error('PersistentDocumentCache', `Failed to invalidate cache by version ${version}`, error);
        }
    }
}
