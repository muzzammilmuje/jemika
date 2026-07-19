import { DocumentCacheProvider } from './DocumentCacheProvider';
import { DocumentModel, DocumentChunk, DocumentId } from './DocumentModel';
import { pluginEventBus } from '../plugins/PluginEventBus';

export class MemoryDocumentCache implements DocumentCacheProvider {
    private documents: Map<DocumentId, DocumentModel> = new Map();
    private chunks: Map<DocumentId, DocumentChunk[]> = new Map();

    public async getDocument(id: DocumentId): Promise<DocumentModel | null> {
        return this.documents.get(id) || null;
    }

    public async saveDocument(document: DocumentModel): Promise<void> {
        this.documents.set(document.id, document);
        pluginEventBus.emit('research:cache-updated', { documentId: document.id });
    }

    public async getChunks(documentId: DocumentId): Promise<DocumentChunk[]> {
        return this.chunks.get(documentId) || [];
    }

    public async saveChunks(documentId: DocumentId, chunks: DocumentChunk[]): Promise<void> {
        this.chunks.set(documentId, chunks);
        pluginEventBus.emit('research:chunks-created', { documentId, chunkCount: chunks.length });
    }

    public async invalidateDocument(id: DocumentId): Promise<void> {
        if (this.documents.has(id)) {
            this.documents.delete(id);
            this.chunks.delete(id);
            pluginEventBus.emit('research:document-invalidated', { documentId: id });
        }
    }
    
    public async invalidateByParserVersion(version: string): Promise<void> {
        const toInvalidate: DocumentId[] = [];
        for (const [id, doc] of this.documents.entries()) {
            if (doc.parserVersion !== version) {
                toInvalidate.push(id);
            }
        }
        for (const id of toInvalidate) {
            await this.invalidateDocument(id);
        }
    }
}
