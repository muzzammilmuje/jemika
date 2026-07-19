import { Annotation } from '../annotations/AnnotationModel';

export class AnnotationSerializer {
    public static serialize(annotation: Annotation): string {
        return JSON.stringify({
            ...annotation,
            __version: 1
        });
    }

    public static deserialize(data: string): Annotation {
        const parsed = JSON.parse(data);
        return {
            id: parsed.id,
            documentId: parsed.documentId,
            type: parsed.type,
            createdAt: parsed.createdAt,
            updatedAt: parsed.updatedAt,
            version: parsed.version,
            location: parsed.location,
            content: parsed.content
        };
    }
}
