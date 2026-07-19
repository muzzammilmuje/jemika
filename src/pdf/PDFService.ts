import * as pdfjsLib from 'pdfjs-dist';
import { FileMetadata } from '../core/store/appStore';
import { invoke } from '@tauri-apps/api/core';

// We need to set up the worker for pdfjs. 
// In Vite, we can import it this way, or set GlobalWorkerOptions.
// Using unpkg or similar for the worker is common, or pointing to local dist.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.mjs',
    import.meta.url
).toString();

export interface PDFMetadata {
    title?: string;
    author?: string;
    subject?: string;
    keywords?: string;
    creator?: string;
    producer?: string;
    creationDate?: string;
    modificationDate?: string;
}

export interface PDFReadingState {
    lastPage: number;
    scrollPosition: number;
    zoomLevel: number;
    viewMode: string;
}

export class PDFService {
    private static instance: PDFService;
    private documentCache: Map<string, pdfjsLib.PDFDocumentProxy> = new Map();
    private readingStateCache: Map<string, PDFReadingState> = new Map();

    private constructor() {}

    public static getInstance(): PDFService {
        if (!PDFService.instance) {
            PDFService.instance = new PDFService();
        }
        return PDFService.instance;
    }

    public async openDocument(file: FileMetadata): Promise<pdfjsLib.PDFDocumentProxy> {
        if (this.documentCache.has(file.id)) {
            return this.documentCache.get(file.id)!;
        }

        try {
            // Fetch bytes via Tauri
            const bytes = await invoke<number[]>('vault.get_file', { path: file.path });
            const data = new Uint8Array(bytes);
            
            const loadingTask = pdfjsLib.getDocument({ data });
            const pdfDoc = await loadingTask.promise;
            
            this.documentCache.set(file.id, pdfDoc);
            
            // Trigger AI hook if any
            this.onDocumentOpened(file.id, pdfDoc);
            
            return pdfDoc;
        } catch (e) {
            console.error("Failed to open PDF document", e);
            throw e;
        }
    }

    public async getMetadata(fileId: string): Promise<PDFMetadata> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error("Document not opened");

        const meta = await doc.getMetadata();
        const info: any = meta.info || {};

        return {
            title: info.Title,
            author: info.Author,
            subject: info.Subject,
            keywords: info.Keywords,
            creator: info.Creator,
            producer: info.Producer,
            creationDate: info.CreationDate,
            modificationDate: info.ModDate
        };
    }

    public async getOutline(fileId: string): Promise<any[]> {
        const doc = this.documentCache.get(fileId);
        if (!doc) return [];
        return await doc.getOutline() || [];
    }

    public async getPageText(fileId: string, pageNumber: number): Promise<string> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error("Document not opened");

        const page = await doc.getPage(pageNumber);
        const textContent = await page.getTextContent();
        
        return textContent.items.map((item: any) => item.str).join(' ');
    }

    public async getDocumentText(fileId: string): Promise<string> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error("Document not opened");

        const numPages = doc.numPages;
        const textPromises = [];

        for (let i = 1; i <= numPages; i++) {
            textPromises.push(this.getPageText(fileId, i));
        }

        const pagesText = await Promise.all(textPromises);
        return pagesText.join('\n\n');
    }

    // --- Core Research API ---
    public async open(file: FileMetadata): Promise<pdfjsLib.PDFDocumentProxy> {
        return this.openDocument(file);
    }
    
    public async extractMetadata(fileId: string): Promise<PDFMetadata> {
        return this.getMetadata(fileId);
    }

    public async extractOutline(fileId: string): Promise<any[]> {
        return this.getOutline(fileId);
    }
    
    public async extractText(fileId: string): Promise<string> {
        return this.getDocumentText(fileId);
    }

    public async renderPage(fileId: string, pageNumber: number, canvas: HTMLCanvasElement, scale: number = 1.0): Promise<void> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error("Document not opened");

        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale });
        
        const context = canvas.getContext('2d');
        if (!context) throw new Error("Could not get canvas context");
        
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        const renderContext = {
            canvasContext: context,
            viewport: viewport
        };
        
        await page.render(renderContext as any).promise;
    }

    public getReadingState(fileId: string): PDFReadingState {
        return this.readingStateCache.get(fileId) || {
            lastPage: 1,
            scrollPosition: 0,
            zoomLevel: 1.0,
            viewMode: 'continuous'
        };
    }

    public saveReadingState(fileId: string, state: Partial<PDFReadingState>) {
        const currentState = this.getReadingState(fileId);
        this.readingStateCache.set(fileId, { ...currentState, ...state });
    }

    public getSelection(): string {
        return window.getSelection()?.toString() || '';
    }

    // --- AI Hooks ---
    
    public onDocumentOpened(fileId: string, doc: pdfjsLib.PDFDocumentProxy) {
        // AI hook extension point
        window.dispatchEvent(new CustomEvent('pdf:opened', { detail: { fileId, doc } }));
    }

    public onPageChanged(fileId: string, pageNumber: number) {
        // AI hook extension point
        window.dispatchEvent(new CustomEvent('pdf:page-changed', { detail: { fileId, pageNumber } }));
    }

    public onSelectionChanged(fileId: string, selectionText: string) {
        // AI hook extension point
        window.dispatchEvent(new CustomEvent('pdf:selection-changed', { detail: { fileId, selectionText } }));
    }
}

export const pdfService = PDFService.getInstance();
