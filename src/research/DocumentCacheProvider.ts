import { DocumentModel, DocumentChunk, DocumentId } from './DocumentModel';

export interface DocumentCacheProvider {
    getDocument(id: DocumentId, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<DocumentModel | null>;
    saveDocument(document: DocumentModel, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<void>;
    
    getChunks(documentId: DocumentId, fingerprint: string, parserVersion: string, schemaVersion: number): Promise<DocumentChunk[]>;
    saveChunks(documentId: DocumentId, chunks: DocumentChunk[], fingerprint: string, parserVersion: string, schemaVersion: number): Promise<void>;
    
    invalidateDocument(id: DocumentId): Promise<void>;
    invalidateByParserVersion(version: string): Promise<void>;
}
