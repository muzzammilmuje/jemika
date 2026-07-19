// Placeholder for DocumentModel until it is implemented in later sprints
export interface DocumentModel {
    id: string;
    title: string;
    chunks: any[];
}

export class DocumentSerializer {
    public static serialize(doc: DocumentModel): string {
        return JSON.stringify({
            ...doc,
            __version: 1
        });
    }

    public static deserialize(data: string): DocumentModel {
        const parsed = JSON.parse(data);
        return {
            id: parsed.id,
            title: parsed.title,
            chunks: parsed.chunks || []
        };
    }
}
