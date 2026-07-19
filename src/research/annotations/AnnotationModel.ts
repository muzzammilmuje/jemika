import { AnnotationLocation } from './AnnotationLocation';

export type AnnotationType = 'highlight' | 'note' | 'bookmark' | 'comment' | 'citation';

export interface Annotation {
    id: string;
    documentId: string;
    type: AnnotationType;
    createdAt: string;
    updatedAt: string;
    version: number;
    location: AnnotationLocation;
    content?: string;
}
