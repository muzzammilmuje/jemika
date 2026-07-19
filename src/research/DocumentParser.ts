import { pdfService } from '../pdf/PDFService';
import { pluginEventBus } from '../plugins/PluginEventBus';
import { FileMetadata } from '../core/store/appStore';
import { 
    DocumentModel, DocumentDiagnostics, DocumentStatistics,
    DocumentSection, DocumentParagraph
} from './DocumentModel';
import { ChunkManager } from './ChunkManager';
import { DocumentCacheProvider } from './DocumentCacheProvider';

export class DocumentParser {
    public readonly parserVersion = '1.0.0';
    
    constructor(
        private cache: DocumentCacheProvider,
        private chunkManager: ChunkManager
    ) {}

    public async parse(file: FileMetadata): Promise<DocumentModel> {
        const documentId = `doc_${file.id}`;
        const fingerprint = `${file.file_size}_${file.modified_at || ''}`;
        const schemaVersion = 1;
        
        const cached = await this.cache.getDocument(documentId, fingerprint, this.parserVersion, schemaVersion);
        if (cached) {
            // Validated by cache provider already
            return cached;
        }

        pluginEventBus.emit('research:parse-started', { documentId, fileId: file.id });
        
        try {
            pluginEventBus.emit('research:parse-progress', { documentId, progress: 10, stage: 'opening' });
            const doc = await pdfService.open(file);
            
            pluginEventBus.emit('research:parse-progress', { documentId, progress: 30, stage: 'metadata' });
            const pdfMeta = await pdfService.extractMetadata(file.id);
            const outline = await pdfService.extractOutline(file.id);
            
            const diagnostics: DocumentDiagnostics = {
                missingMetadata: [],
                malformedOutline: false,
                parsingWarnings: [],
                unsupportedStructures: []
            };

            if (!pdfMeta.title) diagnostics.missingMetadata.push('title');
            if (!pdfMeta.author) diagnostics.missingMetadata.push('author');
            if (!outline || outline.length === 0) {
                diagnostics.parsingWarnings.push('No outline found, fallback hierarchy used.');
            }

            pluginEventBus.emit('research:parse-progress', { documentId, progress: 50, stage: 'text_extraction' });
            const originalText = await pdfService.extractText(file.id);
            const normalizedText = this.normalizeWhitespace(originalText);
            
            pluginEventBus.emit('research:parse-progress', { documentId, progress: 70, stage: 'structure_analysis' });
            
            const headings: DocumentSection[] = [];
            const paragraphs: DocumentParagraph[] = [];
            const pageMapping = new Map<number, string>();
            
            // Basic extraction
            if (outline && outline.length > 0) {
                outline.forEach((item, index) => {
                    headings.push({
                        id: `sec_${index}`,
                        level: 1, 
                        title: item.title,
                        pageStart: 1,
                        pageEnd: doc.numPages,
                        sourceOffsets: [0, originalText.length]
                    });
                });
            } else {
                headings.push({
                    id: `sec_default`,
                    level: 1,
                    title: 'Document',
                    pageStart: 1,
                    pageEnd: doc.numPages,
                    sourceOffsets: [0, originalText.length]
                });
            }
            
            const rawParagraphs = originalText.split(/\n\n+/);
            rawParagraphs.forEach((text, i) => {
                if (text.trim().length > 0) {
                    paragraphs.push({
                        id: `p_${i}`,
                        parentSectionId: headings[0].id,
                        text: this.normalizeWhitespace(text),
                        page: 1,
                        sourceOffsets: [0, 0]
                    });
                }
            });

            pluginEventBus.emit('research:parse-progress', { documentId, progress: 90, stage: 'statistics' });
            const wordCount = normalizedText.split(/\s+/).filter(w => w.length > 0).length;
            const statistics: DocumentStatistics = {
                pageCount: doc.numPages,
                sectionCount: headings.length,
                paragraphCount: paragraphs.length,
                wordCount,
                estimatedReadingTime: Math.max(1, Math.ceil(wordCount / 200))
            };

            const model: DocumentModel = {
                id: documentId,
                fileId: file.id,
                parserVersion: this.parserVersion,
                metadata: pdfMeta as Record<string, any>,
                title: pdfMeta.title || file.filename,
                abstract: null,
                headings,
                paragraphs,
                tables: [],
                figures: [],
                references: [],
                footnotes: [],
                pageMapping,
                normalizedText,
                originalText,
                statistics,
                diagnostics
            };

            const chunks = this.chunkManager.chunkDocument(model);

            await this.cache.saveDocument(model, fingerprint, this.parserVersion, schemaVersion);
            await this.cache.saveChunks(model.id, chunks, fingerprint, this.parserVersion, schemaVersion);

            pluginEventBus.emit('research:parse-finished', { documentId });
            return model;
            
        } catch (error: any) {
            pluginEventBus.emit('research:parse-failed', { documentId, error: error.message });
            throw error;
        }
    }

    private normalizeWhitespace(text: string): string {
        return text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    }
}
