import { ChunkStrategy } from './ChunkStrategy';
import { DocumentModel, DocumentChunk } from './DocumentModel';

export class SectionChunkStrategy implements ChunkStrategy {
    public chunkDocument(document: DocumentModel): DocumentChunk[] {
        const chunks: DocumentChunk[] = [];
        
        // Basic section chunking preserving hierarchy
        document.headings.forEach((heading, index) => {
            // Find paragraphs that belong to this section
            const paragraphs = document.paragraphs.filter(p => p.parentSectionId === heading.id);
            if (paragraphs.length > 0) {
                const text = paragraphs.map(p => p.text).join('\n\n');
                
                chunks.push({
                    id: `chunk_${document.id}_${heading.id}`,
                    documentId: document.id,
                    parentSectionId: heading.id,
                    pageStart: heading.pageStart,
                    pageEnd: paragraphs[paragraphs.length - 1].page,
                    order: index,
                    sourceOffsets: [
                        heading.sourceOffsets ? heading.sourceOffsets[0] : 0, 
                        paragraphs[paragraphs.length - 1].sourceOffsets ? paragraphs[paragraphs.length - 1].sourceOffsets![1] : 0
                    ],
                    text
                });
            }
        });
        
        // If there are paragraphs without a section, bundle them
        const orphaned = document.paragraphs.filter(p => !p.parentSectionId);
        if (orphaned.length > 0) {
            const text = orphaned.map(p => p.text).join('\n\n');
            chunks.push({
                id: `chunk_${document.id}_orphan`,
                documentId: document.id,
                pageStart: orphaned[0].page,
                pageEnd: orphaned[orphaned.length - 1].page,
                order: document.headings.length, // Put at end
                sourceOffsets: [
                    orphaned[0].sourceOffsets ? orphaned[0].sourceOffsets[0] : 0,
                    orphaned[orphaned.length - 1].sourceOffsets ? orphaned[orphaned.length - 1].sourceOffsets![1] : 0
                ],
                text
            });
        }
        
        return chunks;
    }
}
