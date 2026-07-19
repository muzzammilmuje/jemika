import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { Logger } from '../utils/Logger';

export type EventType = 
    | 'FileCreated' 
    | 'FileDeleted' 
    | 'FileRenamed' 
    | 'FileModified' 
    | 'WikiLinkUpdated' 
    | 'MetadataUpdated';

export interface AppEvent {
    type: EventType;
    path: string;
    oldPath?: string; // For renames
    data?: any;
}

type EventCallback = (event: AppEvent) => void;

class EventBusImpl {
    private listeners: Map<EventType, Set<EventCallback>> = new Map();
    private unlistenTauriFns: UnlistenFn[] = [];
    private isInitialized = false;

    async initialize() {
        if (this.isInitialized) return;
        
        // Listen to native Tauri events from the Watcher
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
