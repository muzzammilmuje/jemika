import { DocumentModel, DocumentChunk, DocumentId } from './DocumentModel';

export interface DocumentCacheProvider {
    getDocument(id: DocumentId): Promise<DocumentModel | null>;
    saveDocument(document: DocumentModel): Promise<void>;
    
    getChunks(documentId: DocumentId): Promise<DocumentChunk[]>;
    saveChunks(documentId: DocumentId, chunks: DocumentChunk[]): Promise<void>;
    
    invalidateDocument(id: DocumentId): Promise<void>;
    invalidateByParserVersion(version: string): Promise<void>;
}
