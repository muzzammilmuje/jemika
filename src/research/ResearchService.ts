import { DocumentParser } from './DocumentParser';
import { ChunkManager } from './ChunkManager';
import { SectionChunkStrategy } from './SectionChunkStrategy';
import { MemoryDocumentCache } from './MemoryDocumentCache';

export const documentCache = new MemoryDocumentCache();
export const chunkManager = new ChunkManager(new SectionChunkStrategy());
export const documentParser = new DocumentParser(documentCache, chunkManager);
