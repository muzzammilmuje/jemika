import * as pdfjsLib from 'pdfjs-dist';
import { FileStream } from '../core/stream/FileStream';
import { EventBus } from '../core/events/EventBus';

/**
 * TauriPDFTransport
 *
 * Bridges PDF.js range requests to the Rust file streaming backend.
 *
 * Architecture:
 *   PDF.js → requestDataRange(begin, end)
 *          → invoke('vault.file_read_chunk', { path, offset, length })
 *          → Rust opens file, seeks, reads, closes (stateless)
 *          → Uint8Array → onDataRange(begin, data)
 *          → PDF.js renders
 *
 * Error contract (CRITICAL):
 *   requestDataRange is declared `void` by PDF.js.  Any unhandled rejection
 *   inside an `async void` callback will crash the PDF.js worker thread and
 *   leave the viewer in an unrecoverable state.
 *
 *   On error we MUST:
 *     1. Catch the error — never let it propagate
 *     2. Emit 'pdf:stream-error' on EventBus so the UI can display a toast
 *     3. Call onDataRange(begin, new Uint8Array(0)) — this tells PDF.js the
 *        chunk is corrupt/missing so it raises a structured "Invalid PDF
 *        structure" error to the UI instead of hanging the worker.
 *
 * This class is internal — it must NOT be imported directly by UI components.
 * All access must go through PDFService.
 */
export class TauriPDFTransport extends pdfjsLib.PDFDataRangeTransport {
    private readonly stream: FileStream;
    private isAborted: boolean = false;

    constructor(length: number, initialData: Uint8Array, stream: FileStream) {
        super(length, initialData);
        this.stream = stream;
    }

    /**
     * Called by PDF.js when it needs bytes [begin, end).
     * Must never throw — see error contract above.
     */
    public async requestDataRange(begin: number, end: number): Promise<void> {
        if (this.isAborted) return;

        // Emit a (throttled) diagnostic event so debug tooling can observe
        // the range request pattern.
        EventBus.emit({
            type: 'pdf:range-request',
            path: this.stream.path,
            data: { begin, end },
        });

        try {
            const chunkBuffer = await this.stream.read(begin, end - begin);

            // Guard: if abort() was called while the IPC was in flight, discard
            // the result rather than calling onDataRange on a dead transport.
            if (this.isAborted) return;

            this.onDataRange(begin, new Uint8Array(chunkBuffer));
        } catch (e: any) {
            // ── Error path ────────────────────────────────────────────────
            // 1. Log to console for developer visibility.
            console.error(
                `[TauriPDFTransport] Failed to read range ${begin}-${end} ` +
                `from '${this.stream.path}':`,
                e
            );

            // 2. Notify the application via EventBus so the UI can show a
            //    user-facing message (toast / overlay). Uses 'pdf:stream-error'
            //    (immediate policy) so it is never debounced.
            EventBus.emit({
                type: 'pdf:stream-error',
                path: this.stream.path,
                data: {
                    begin,
                    end,
                    error: e instanceof Error ? e.message : String(e),
                },
            });

            // 3. Return a zero-length chunk to PDF.js.  This causes PDF.js to
            //    surface a structured "Invalid PDF structure" error rather than
            //    hanging the worker indefinitely.
            //    DO NOT throw here — it would become an unhandled rejection.
            if (!this.isAborted) {
                this.onDataRange(begin, new Uint8Array(0));
            }
        }
    }

    /**
     * Called when the viewer is destroyed or the document is closed.
     * Sets the abort flag so any in-flight IPC responses are silently dropped.
     * No action needed on the Rust side — file_read_chunk is stateless.
     */
    public abort(): void {
        this.isAborted = true;
    }

    /**
     * Called by PDFService after the document loads successfully.
     * Emits 'pdf:stream-complete' so subscribers (e.g. AI hooks) know the
     * full document structure is available.
     */
    public notifyComplete(): void {
        EventBus.emit({
            type: 'pdf:stream-complete',
            path: this.stream.path,
            data: { totalLength: this['length'] },
        });
    }
}
