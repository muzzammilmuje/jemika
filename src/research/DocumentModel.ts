export type DocumentId = string;

export interface DocumentStatistics {
    pageCount: number;
    sectionCount: number;
    paragraphCount: number;
    wordCount: number;
    estimatedReadingTime: number; // in minutes
}

export interface DocumentDiagnostics {
    missingMetadata: string[];
    malformedOutline: boolean;
    parsingWarnings: string[];
    unsupportedStructures: string[];
}

export interface DocumentSection {
    id: string;
    level: number;
    title: string;
    pageStart: number;
    pageEnd: number;
    sourceOffsets?: [number, number];
}

export interface DocumentParagraph {
    id: string;
    parentSectionId?: string;
    text: string;
    page: number;
    sourceOffsets?: [number, number];
}

export interface DocumentTable {
    id: string;
    caption?: string;
    page: number;
}

export interface DocumentFigure {
    id: string;
    caption?: string;
    page: number;
}

export interface DocumentReference {
    id: string;
    text: string;
    page?: number;
}

export interface DocumentAnnotation {
    id: string;
    text: string;
    page: number;
}

export interface DocumentModel {
    id: DocumentId;
    fileId: string;
    parserVersion: string;
    
    metadata: Record<string, any>;
    title: string | null;
    abstract: string | null;
    
    headings: DocumentSection[];
    paragraphs: DocumentParagraph[];
    tables: DocumentTable[];
    figures: DocumentFigure[];
    references: DocumentReference[];
    footnotes: DocumentAnnotation[];
    
    pageMapping: Map<number, string>; // page num -> chunk/section mapping if needed
    
    normalizedText: string;
    originalText: string;
    
    statistics: DocumentStatistics;
    diagnostics: DocumentDiagnostics;
}

export interface DocumentChunk {
    id: string;
    documentId: DocumentId;
    parentSectionId?: string;
    pageStart: number;
    pageEnd: number;
    order: number;
    sourceOffsets: [number, number];
    text: string;
}
