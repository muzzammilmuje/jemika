import { DocumentModel, DocumentChunk } from './DocumentModel';
import { ChunkStrategy } from './ChunkStrategy';

export class ChunkManager {
    private strategy: ChunkStrategy;
    
    constructor(strategy: ChunkStrategy) {
        this.strategy = strategy;
    }
    
    public setStrategy(strategy: ChunkStrategy) {
        this.strategy = strategy;
    }
    
    public chunkDocument(document: DocumentModel): DocumentChunk[] {
        return this.strategy.chunkDocument(document);
    }
}
