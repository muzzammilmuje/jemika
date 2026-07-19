export interface AnnotationLocation {
    documentId: string;
    page?: number;
    chunkId?: string;
    startOffset?: number;
    endOffset?: number;
}
