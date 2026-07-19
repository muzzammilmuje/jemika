/**
 * TauriPDFTransport.test.ts
 *
 * Unit tests for the PDF range transport layer.
 *
 * Strategy:
 *   - Mock @tauri-apps/api/core so no real IPC is invoked.
 *   - Mock pdfjs-dist to extract what TauriPDFTransport passes to onDataRange.
 *   - Capture EventBus emissions by subscribing before each test.
 *
 * Run with:  npm test  (→ vitest run)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Mock Tauri IPC ────────────────────────────────────────────────────────────
// Must be hoisted before imports that use it.
vi.mock('@tauri-apps/api/core', () => ({
    invoke: vi.fn(),
}));

// ── Mock Tauri event listener (used by EventBus.initialize) ──────────────────
vi.mock('@tauri-apps/api/event', () => ({
    listen: vi.fn().mockResolvedValue(() => {}),
    UnlistenFn: undefined,
}));

// ── Mock pdfjs-dist PDFDataRangeTransport ────────────────────────────────────
// We only need the base class to exist so TauriPDFTransport can extend it.
// We capture `onDataRange` calls to verify correct bytes are delivered.
const mockOnDataRange = vi.fn();

vi.mock('pdfjs-dist', () => {
    class PDFDataRangeTransport {
        length: number;
        initialData: Uint8Array;
        constructor(length: number, initialData: Uint8Array) {
            this.length = length;
            this.initialData = initialData;
        }
        onDataRange(begin: number, chunk: Uint8Array) {
            mockOnDataRange(begin, chunk);
        }
    }
    return { PDFDataRangeTransport };
});

// ── Now import the modules under test ────────────────────────────────────────
import { invoke } from '@tauri-apps/api/core';
import { TauriPDFTransport } from './TauriPDFTransport';
import { EventBus } from '../core/events/EventBus';
import { TauriFileStream } from '../core/stream/FileStream';

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a TauriFileStream that points to a fake path.
 * The actual `invoke` will be controlled by the mock.
 */
function makeStream(path = 'test/document.pdf'): TauriFileStream {
    return new TauriFileStream(path);
}

/**
 * Build a TauriPDFTransport with a minimal 1-byte initialData so the
 * constructor doesn't require real PDF bytes.
 */
function makeTransport(stream: TauriFileStream): TauriPDFTransport {
    const initialData = new Uint8Array([0x25]); // '%' — first byte of a PDF header
    return new TauriPDFTransport(1_000_000, initialData, stream);
}

// ─────────────────────────────────────────────────────────────────────────────
// Test suite
// ─────────────────────────────────────────────────────────────────────────────

describe('TauriPDFTransport', () => {
    let emittedEvents: Array<{ type: string; path: string; data?: any }>;
    let unsubscribeError: () => void;
    let unsubscribeRequest: () => void;
    let unsubscribeComplete: () => void;

    beforeEach(() => {
        emittedEvents = [];
        mockOnDataRange.mockClear();
        vi.mocked(invoke).mockReset();

        // Subscribe to all PDF events so we can assert on them.
        unsubscribeError   = EventBus.subscribe('pdf:stream-error',    (e) => emittedEvents.push(e));
        unsubscribeRequest = EventBus.subscribe('pdf:range-request',   (e) => emittedEvents.push(e));
        unsubscribeComplete= EventBus.subscribe('pdf:stream-complete', (e) => emittedEvents.push(e));
    });

    afterEach(() => {
        unsubscribeError();
        unsubscribeRequest();
        unsubscribeComplete();
    });

    // ── Test 1: success path ───────────────────────────────────────────────

    it('delivers correct Uint8Array to onDataRange on success', async () => {
        // Rust returns an array of numbers; Tauri serialises Vec<u8> this way.
        const fakeBytes = [0x25, 0x50, 0x44, 0x46]; // %PDF
        vi.mocked(invoke).mockResolvedValueOnce(fakeBytes);

        const stream = makeStream();
        const transport = makeTransport(stream);

        await transport.requestDataRange(0, 4);

        // onDataRange must have been called once with the correct begin offset
        // and a Uint8Array containing exactly the bytes Rust returned.
        expect(mockOnDataRange).toHaveBeenCalledOnce();
        const [begin, chunk] = mockOnDataRange.mock.calls[0] as [number, Uint8Array];
        expect(begin).toBe(0);
        expect(chunk).toBeInstanceOf(Uint8Array);
        expect(Array.from(chunk)).toEqual(fakeBytes);
    });

    it('passes correct path, offset, and length to Rust', async () => {
        vi.mocked(invoke).mockResolvedValueOnce([]);

        const stream = makeStream('papers/large.pdf');
        const transport = makeTransport(stream);

        await transport.requestDataRange(65536, 131072);

        expect(invoke).toHaveBeenCalledWith('vault.file_read_chunk', {
            path: 'papers/large.pdf',
            offset: 65536,
            length: 65536, // end - begin
        });
    });

    it('emits pdf:range-request event on each range call', async () => {
        vi.mocked(invoke).mockResolvedValue([]);

        const stream = makeStream('doc.pdf');
        const transport = makeTransport(stream);

        await transport.requestDataRange(0, 100);
        await transport.requestDataRange(100, 200);

        // Because pdf:range-request is throttled (500ms), both calls within
        // the same synchronous block may merge — but at least one must fire.
        const requestEvents = emittedEvents.filter(e => e.type === 'pdf:range-request');
        expect(requestEvents.length).toBeGreaterThanOrEqual(1);
        expect(requestEvents[0].path).toBe('doc.pdf');
    });

    // ── Test 2: failure path ───────────────────────────────────────────────

    it('emits pdf:stream-error and returns Uint8Array(0) on Rust failure', async () => {
        const mockError = new Error('file locked by OS');
        vi.mocked(invoke).mockRejectedValueOnce(mockError);

        const stream = makeStream('locked.pdf');
        const transport = makeTransport(stream);

        // This MUST NOT throw — unhandled rejection would crash the PDF.js worker.
        await expect(transport.requestDataRange(0, 64)).resolves.toBeUndefined();

        // EventBus must have emitted the error event.
        const errorEvents = emittedEvents.filter(e => e.type === 'pdf:stream-error');
        expect(errorEvents).toHaveLength(1);
        expect(errorEvents[0].path).toBe('locked.pdf');
        expect(errorEvents[0].data.error).toContain('file locked by OS');
        expect(errorEvents[0].data.begin).toBe(0);
        expect(errorEvents[0].data.end).toBe(64);

        // onDataRange must have been called with an empty chunk — PDF.js
        // surfaces a structured error instead of hanging.
        expect(mockOnDataRange).toHaveBeenCalledOnce();
        const [begin, chunk] = mockOnDataRange.mock.calls[0] as [number, Uint8Array];
        expect(begin).toBe(0);
        expect(chunk).toBeInstanceOf(Uint8Array);
        expect(chunk.length).toBe(0);
    });

    it('does not call onDataRange after abort()', async () => {
        vi.mocked(invoke).mockResolvedValue([0x00]);

        const stream = makeStream('aborting.pdf');
        const transport = makeTransport(stream);

        // Abort before the async IPC resolves.
        transport.abort();
        await transport.requestDataRange(0, 64);

        expect(mockOnDataRange).not.toHaveBeenCalled();
    });

    it('silently discards in-flight response after abort()', async () => {
        // The invoke resolves after abort() is called.
        let resolveInvoke!: (v: number[]) => void;
        vi.mocked(invoke).mockReturnValueOnce(
            new Promise<number[]>((res) => { resolveInvoke = res; })
        );

        const stream = makeStream('in-flight.pdf');
        const transport = makeTransport(stream);

        const requestPromise = transport.requestDataRange(0, 64);
        transport.abort();          // abort while in-flight
        resolveInvoke([0xAA, 0xBB]); // now resolve the IPC
        await requestPromise;

        expect(mockOnDataRange).not.toHaveBeenCalled();
    });

    // ── Test 3: notifyComplete ─────────────────────────────────────────────

    it('emits pdf:stream-complete when notifyComplete() is called', () => {
        const stream = makeStream('complete.pdf');
        const transport = makeTransport(stream);

        transport.notifyComplete();

        const completeEvents = emittedEvents.filter(e => e.type === 'pdf:stream-complete');
        expect(completeEvents).toHaveLength(1);
        expect(completeEvents[0].path).toBe('complete.pdf');
    });

    // ── Test 4: concurrent requests ────────────────────────────────────────

    it('handles concurrent range requests without corruption', async () => {
        const regionA = Array.from({ length: 64 }, () => 0xAA);
        const regionB = Array.from({ length: 64 }, () => 0xBB);
        const regionC = Array.from({ length: 64 }, () => 0xCC);

        vi.mocked(invoke)
            .mockResolvedValueOnce(regionA) // first call
            .mockResolvedValueOnce(regionB) // second call
            .mockResolvedValueOnce(regionC); // third call

        const stream = makeStream('concurrent.pdf');
        const transport = makeTransport(stream);

        // Fire three requests concurrently.
        await Promise.all([
            transport.requestDataRange(0, 64),
            transport.requestDataRange(64, 128),
            transport.requestDataRange(128, 192),
        ]);

        expect(mockOnDataRange).toHaveBeenCalledTimes(3);

        // Map each call by begin offset and verify correct bytes.
        const calls = new Map<number, Uint8Array>(
            (mockOnDataRange.mock.calls as [number, Uint8Array][]).map(
                ([begin, chunk]) => [begin, chunk] as [number, Uint8Array]
            )
        );

        expect(Array.from(calls.get(0)!)).toEqual(regionA);
        expect(Array.from(calls.get(64)!)).toEqual(regionB);
        expect(Array.from(calls.get(128)!)).toEqual(regionC);
    });
});
