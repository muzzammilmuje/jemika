import * as pdfjsLib from 'pdfjs-dist';
import { FileMetadata } from '../core/store/appStore';
import { TauriFileStream } from '../core/stream/FileStream';
import { TauriPDFTransport } from './TauriPDFTransport';
import { EventBus } from '../core/events/EventBus';

// Point PDF.js at its Web Worker. In Vite the `new URL(…, import.meta.url)`
// pattern ensures the worker bundle is resolved correctly in both dev and prod.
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

/**
 * PDFService — the single public API for all PDF operations in ZeeVault.
 *
 * Architectural boundary:
 *   UI components → PDFService → TauriPDFTransport → Rust streaming
 *
 * UI components MUST NOT import TauriPDFTransport directly.
 * All EventBus wiring for PDF events lives here or in TauriPDFTransport —
 * never in UI components.
 */
export class PDFService {
    private static instance: PDFService;
    private documentCache: Map<string, pdfjsLib.PDFDocumentProxy> = new Map();
    private transportCache: Map<string, TauriPDFTransport> = new Map();
    private readingStateCache: Map<string, PDFReadingState> = new Map();

    private constructor() {}

    public static getInstance(): PDFService {
        if (!PDFService.instance) {
            PDFService.instance = new PDFService();
        }
        return PDFService.instance;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Document lifecycle
    // ─────────────────────────────────────────────────────────────────────────

    public async openDocument(file: FileMetadata): Promise<pdfjsLib.PDFDocumentProxy> {
        // Return cached document if already open.
        if (this.documentCache.has(file.id)) {
            return this.documentCache.get(file.id)!;
        }

        // Build the streaming transport. The stream is stateless on the Rust
        // side — each read opens, seeks, reads, and closes the file handle.
        const stream = new TauriFileStream(file.path);
        const size = await stream.getSize();

        // Fetch the initial chunk (header + cross-reference table).
        // 64 KB is sufficient for the vast majority of PDFs.
        const initialChunkSize = Math.min(65536, size);
        const initialBuffer = await stream.read(0, initialChunkSize);
        const initialData = new Uint8Array(initialBuffer);

        const transport = new TauriPDFTransport(size, initialData, stream);

        try {
            const loadingTask = pdfjsLib.getDocument({ range: transport });
            const pdfDoc = await loadingTask.promise;

            this.documentCache.set(file.id, pdfDoc);
            this.transportCache.set(file.id, transport);

            // Notify that the document structure is fully available.
            transport.notifyComplete();

            // Emit the document-opened hook (uses EventBus, not window).
            this.onDocumentOpened(file.id, pdfDoc);

            return pdfDoc;
        } catch (e) {
            // Transport must be aborted so any queued range requests are
            // silently discarded rather than racing with the error path.
            transport.abort();
            console.error('[PDFService] Failed to open PDF document:', file.path, e);
            throw e;
        }
    }

    /**
     * Close and evict a document from the cache. Aborts the transport so
     * in-flight range requests are discarded gracefully.
     */
    public closeDocument(fileId: string): void {
        const transport = this.transportCache.get(fileId);
        if (transport) {
            transport.abort();
            this.transportCache.delete(fileId);
        }
        this.documentCache.delete(fileId);
        this.readingStateCache.delete(fileId);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Metadata & content extraction
    // ─────────────────────────────────────────────────────────────────────────

    public async getMetadata(fileId: string): Promise<PDFMetadata> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error('Document not opened');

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
            modificationDate: info.ModDate,
        };
    }

    public async getOutline(fileId: string): Promise<any[]> {
        const doc = this.documentCache.get(fileId);
        if (!doc) return [];
        return (await doc.getOutline()) || [];
    }

    public async getPageText(fileId: string, pageNumber: number): Promise<string> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error('Document not opened');

        const page = await doc.getPage(pageNumber);
        const textContent = await page.getTextContent();
        return textContent.items.map((item: any) => item.str).join(' ');
    }

    public async getDocumentText(fileId: string): Promise<string> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error('Document not opened');

        const numPages = doc.numPages;
        const textPromises: Promise<string>[] = [];
        for (let i = 1; i <= numPages; i++) {
            textPromises.push(this.getPageText(fileId, i));
        }
        const pagesText = await Promise.all(textPromises);
        return pagesText.join('\n\n');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Core Research API (public surface — must not change between sprints)
    // ─────────────────────────────────────────────────────────────────────────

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

    public async renderPage(
        fileId: string,
        pageNumber: number,
        canvas: HTMLCanvasElement,
        scale: number = 1.0
    ): Promise<void> {
        const doc = this.documentCache.get(fileId);
        if (!doc) throw new Error('Document not opened');

        const page = await doc.getPage(pageNumber);
        const viewport = page.getViewport({ scale });

        const context = canvas.getContext('2d');
        if (!context) throw new Error('Could not get canvas context');

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        await page.render({ canvasContext: context, viewport } as any).promise;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Reading state persistence (in-memory; persisted to SQLite by the caller)
    // ─────────────────────────────────────────────────────────────────────────

    public getReadingState(fileId: string): PDFReadingState {
        return this.readingStateCache.get(fileId) || {
            lastPage: 1,
            scrollPosition: 0,
            zoomLevel: 1.0,
            viewMode: 'continuous',
        };
    }

    public saveReadingState(fileId: string, state: Partial<PDFReadingState>): void {
        const currentState = this.getReadingState(fileId);
        this.readingStateCache.set(fileId, { ...currentState, ...state });
    }

    public getSelection(): string {
        return window.getSelection()?.toString() || '';
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AI / Plugin hooks
    //
    // These use EventBus instead of window.dispatchEvent so that downstream
    // plugins and the AI layer subscribe through the same typed, policy-aware
    // bus as the rest of the application.
    // ─────────────────────────────────────────────────────────────────────────

    public onDocumentOpened(fileId: string, doc: pdfjsLib.PDFDocumentProxy): void {
        EventBus.emit({
            type: 'pdf:stream-complete',
            path: fileId,
            data: { fileId, numPages: doc.numPages },
        });
    }

    public onPageChanged(fileId: string, pageNumber: number): void {
        EventBus.emit({
            type: 'pdf:range-request',
            path: fileId,
            data: { fileId, pageNumber },
        });
    }

    public onSelectionChanged(fileId: string, selectionText: string): void {
        EventBus.emit({
            type: 'pdf:range-request',
            path: fileId,
            data: { fileId, selectionText },
        });
    }
}

export const pdfService = PDFService.getInstance();
