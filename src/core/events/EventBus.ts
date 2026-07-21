import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { Logger } from '../utils/Logger';
import { getEventPolicy } from './EventPolicy';

// ── Vault filesystem events ─────────────────────────────────────────────────
type VaultEventType =
    | 'FileCreated'
    | 'FileDeleted'
    | 'FileRenamed'
    | 'FileModified'
    | 'WikiLinkUpdated'
    | 'MetadataUpdated';

// ── PDF streaming events (Sprint 23) ───────────────────────────────────────
// These are pure frontend events – they never cross the Tauri IPC boundary.
// TauriPDFTransport emits them so the UI (toasts, overlays) can react
// without polling or window.dispatchEvent hacks.
export type PDFEventType =
    | 'pdf:range-request'   // A range was requested from PDF.js
    | 'pdf:stream-error'    // Rust returned an error for a chunk request
    | 'pdf:stream-complete'; // The full document was successfully loaded

// ── Embedding events (Sprint 24) ───────────────────────────────────────
export type EmbeddingEventType =
    | 'embedding:queued'
    | 'embedding:started'
    | 'embedding:completed'
    | 'embedding:cancelled'
    | 'embedding:error';

// ── Combined public type ─────────────────────────────────────────────────────
export type EventType = VaultEventType | PDFEventType | EmbeddingEventType;

export interface AppEvent {
    type: EventType;
    path: string;
    oldPath?: string; // For rename events
    data?: any;
}

type EventCallback = (event: AppEvent) => void;

class EventBusImpl {
    private listeners: Map<EventType, Set<EventCallback>> = new Map();
    private unlistenTauriFns: UnlistenFn[] = [];
    private isInitialized = false;

    private debounceTimers: Map<string, number> = new Map();
    private throttleTimers: Map<string, number> = new Map();

    async initialize() {
        if (this.isInitialized) return;

        // Listen to native Tauri events from the file watcher
        try {
            const unlistenCreate = await listen<any>('vault://file-created', (e) => {
                this.emit({ type: 'FileCreated', path: e.payload.path });
            });
            const unlistenDelete = await listen<any>('vault://file-deleted', (e) => {
                this.emit({ type: 'FileDeleted', path: e.payload.path });
            });
            const unlistenModify = await listen<any>('vault://file-modified', (e) => {
                this.emit({ type: 'FileModified', path: e.payload.path });
            });
            const unlistenRename = await listen<any>('vault://file-renamed', (e) => {
                this.emit({ type: 'FileRenamed', path: e.payload.new_path, oldPath: e.payload.old_path });
            });

            this.unlistenTauriFns.push(unlistenCreate, unlistenDelete, unlistenModify, unlistenRename);
            this.isInitialized = true;
            Logger.info('EventBus', 'Successfully initialized Tauri event listeners');
        } catch (err) {
            Logger.error('EventBus', 'Failed to initialize Tauri listeners', err);
        }
    }

    subscribe(type: EventType, callback: EventCallback): () => void {
        if (!this.listeners.has(type)) {
            this.listeners.set(type, new Set());
        }
        this.listeners.get(type)!.add(callback);

        return () => {
            this.listeners.get(type)?.delete(callback);
        };
    }

    emit(event: AppEvent) {
        const policy = getEventPolicy(event.type);
        const eventKey = `${event.type}:${event.path}`;

        if (policy.mode === 'debounce') {
            const timer = this.debounceTimers.get(eventKey);
            if (timer) window.clearTimeout(timer);

            this.debounceTimers.set(eventKey, window.setTimeout(() => {
                this.executeEmit(event);
                this.debounceTimers.delete(eventKey);
            }, policy.interval || 300));
        } else if (policy.mode === 'throttle') {
            const lastEmit = this.throttleTimers.get(eventKey);
            const now = Date.now();

            if (!lastEmit || now - lastEmit >= (policy.interval || 300)) {
                this.throttleTimers.set(eventKey, now);
                this.executeEmit(event);
            }
        } else {
            this.executeEmit(event);
        }
    }

    private executeEmit(event: AppEvent) {
        Logger.debug('EventBus', `Emitting ${event.type}`, event);
        const typeListeners = this.listeners.get(event.type);
        if (typeListeners) {
            typeListeners.forEach(callback => {
                try {
                    callback(event);
                } catch (err) {
                    Logger.error('EventBus', `Error in event listener for ${event.type}`, err);
                }
            });
        }
    }

    async destroy() {
        for (const unlisten of this.unlistenTauriFns) {
            unlisten();
        }
        this.unlistenTauriFns = [];
        this.listeners.clear();
        this.isInitialized = false;
    }
}

export const EventBus = new EventBusImpl();
