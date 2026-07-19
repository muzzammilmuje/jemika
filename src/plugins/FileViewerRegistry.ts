import React from 'react';
import { FileMetadata } from '../core/store/appStore';

export interface ViewerProps {
    file: FileMetadata;
    isActive: boolean;
}

export interface ViewerRegistration {
    id: string;
    mimeTypes: string[];
    priority: number;
    component: React.ComponentType<ViewerProps>;
}

class FileViewerRegistry {
    private viewers: Map<string, ViewerRegistration> = new Map();

    public register(registration: ViewerRegistration) {
        this.viewers.set(registration.id, registration);
        console.log(`[FileViewerRegistry] Registered viewer: ${registration.id} for MIME types: ${registration.mimeTypes.join(', ')} with priority: ${registration.priority}`);
    }

    public unregister(id: string) {
        this.viewers.delete(id);
    }

    public getViewerForMimeType(mimeType: string | null): React.ComponentType<ViewerProps> | null {
        if (!mimeType) return null;

        let bestMatch: ViewerRegistration | null = null;

        for (const viewer of this.viewers.values()) {
            if (viewer.mimeTypes.includes(mimeType)) {
                if (!bestMatch || viewer.priority > bestMatch.priority) {
                    bestMatch = viewer;
                }
            }
        }

        // Also check wildcard fallbacks (e.g., text/*)
        if (!bestMatch) {
            const genericMimeType = mimeType.split('/')[0] + '/*';
            for (const viewer of this.viewers.values()) {
                if (viewer.mimeTypes.includes(genericMimeType)) {
                    if (!bestMatch || viewer.priority > bestMatch.priority) {
                        bestMatch = viewer;
                    }
                }
            }
        }

        return bestMatch ? bestMatch.component : null;
    }
    
    // Fallback mapping for testing when mime_type might be null
    public getViewerForExtension(extension: string | null): React.ComponentType<ViewerProps> | null {
        if (!extension) return null;
        
        let mimeType = 'application/octet-stream';
        
        switch (extension.toLowerCase()) {
            case 'md':
            case 'txt':
            case 'json':
            case 'csv':
                mimeType = `text/${extension}`;
                break;
            case 'pdf':
                mimeType = 'application/pdf';
                break;
            case 'png':
            case 'jpg':
            case 'jpeg':
            case 'gif':
            case 'svg':
            case 'webp':
                mimeType = `image/${extension}`;
                break;
            case 'mp4':
            case 'webm':
                mimeType = `video/${extension}`;
                break;
            case 'mp3':
            case 'wav':
            case 'ogg':
                mimeType = `audio/${extension}`;
                break;
        }
        
        return this.getViewerForMimeType(mimeType);
    }

    public getAllViewers(): ViewerRegistration[] {
        return Array.from(this.viewers.values());
    }
}

export const fileViewerRegistry = new FileViewerRegistry();
