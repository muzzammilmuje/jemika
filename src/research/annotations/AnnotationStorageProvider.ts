import { Annotation } from './AnnotationModel';

export interface AnnotationStorageProvider {
    create(annotation: Annotation): Promise<void>;
    get(id: string): Promise<Annotation | null>;
    update(annotation: Annotation): Promise<void>;
    delete(id: string): Promise<void>;
}

export class MemoryAnnotationStorage implements AnnotationStorageProvider {
    private annotations: Map<string, Annotation> = new Map();

    public async create(annotation: Annotation): Promise<void> {
        this.annotations.set(annotation.id, annotation);
    }

    public async get(id: string): Promise<Annotation | null> {
        return this.annotations.get(id) || null;
    }

    public async update(annotation: Annotation): Promise<void> {
        this.annotations.set(annotation.id, annotation);
    }

    public async delete(id: string): Promise<void> {
        this.annotations.delete(id);
    }
}
