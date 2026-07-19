import { DocumentModel, DocumentChunk } from './DocumentModel';

export interface ChunkStrategy {
    chunkDocument(document: DocumentModel): DocumentChunk[];
}
