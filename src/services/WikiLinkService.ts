import { invoke } from '@tauri-apps/api/core';
import { WikiLinkProvider } from '../editor/WikiLinkProvider';
import { EventBus } from '../core/events/EventBus';

interface CacheEntry<T> {
    data: T;
    timestamp: number;
}

/**
 * Service that connects the editor WikiLinkProvider interface to Tauri backend.
 * Uses an LRU cache with time-to-live and invalidates aggressively on file system events.
 */
export class WikiLinkService implements WikiLinkProvider {
    private autocompleteCache = new Map<string, CacheEntry<{ path: string; filename: string }[]>>();
    private previewCache = new Map<string, CacheEntry<{ metadata: any; snippet: string | null }>>();
    private headingsCache = new Map<string, CacheEntry<string[]>>();
    
    private readonly TTL_MS = 60000; // 1 minute
    private readonly MAX_CACHE_SIZE = 500;

    constructor() {
        // Invalidate caches when files change
        EventBus.subscribe('FileCreated', () => this.clearCaches());
        EventBus.subscribe('FileDeleted', () => this.clearCaches());
        EventBus.subscribe('FileRenamed', () => this.clearCaches());
        EventBus.subscribe('FileModified', (e) => {
            this.previewCache.delete(e.path);
            this.headingsCache.delete(e.path);
        });
    }

    private clearCaches() {
        this.autocompleteCache.clear();
        this.previewCache.clear();
        this.headingsCache.clear();
    }

    private enforceCacheLimit(cache: Map<string, CacheEntry<any>>) {
        if (cache.size > this.MAX_CACHE_SIZE) {
            const oldest = Array.from(cache.entries())
                .sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
            if (oldest) {
                cache.delete(oldest[0]);
            }
        }
    }

    private getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
        const entry = cache.get(key);
        if (entry && Date.now() - entry.timestamp < this.TTL_MS) {
            return entry.data;
        }
        return null;
    }

    private setCache<T>(cache: Map<string, CacheEntry<T>>, key: string, data: T) {
        cache.set(key, { data, timestamp: Date.now() });
        this.enforceCacheLimit(cache);
    }

    async autocomplete(query: string): Promise<{ path: string; filename: string }[]> {
        const cached = this.getCached(this.autocompleteCache, query);
        if (cached) return cached;

        try {
            const results = await invoke<{ path: string; filename: string }[]>('vault.autocomplete_links', { query });
            this.setCache(this.autocompleteCache, query, results);
            return results;
        } catch (error) {
            console.error('Autocomplete failed:', error);
            return [];
        }
    }

    async preview(path: string): Promise<{ metadata: any; snippet: string | null }> {
        const cached = this.getCached(this.previewCache, path);
        if (cached) return cached;

        try {
            const result = await invoke<{ metadata: any; snippet: string | null }>('vault.get_preview', { path });
            this.setCache(this.previewCache, path, result);
            return result;
        } catch (error) {
            console.error('Preview failed:', error);
            throw error;
        }
    }

    async headings(path: string): Promise<string[]> {
        const cached = this.getCached(this.headingsCache, path);
        if (cached) return cached;

        try {
            const result = await invoke<string[]>('vault.get_headings', { path });
            this.setCache(this.headingsCache, path, result);
            return result;
        } catch (error) {
            console.error('Get headings failed:', error);
            return [];
        }
    }

    async exists(path: string): Promise<boolean> {
        try {
            return await invoke<boolean>('vault_check_exists', { path });
        } catch (error) {
            return false;
        }
    }
}
