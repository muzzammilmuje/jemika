import { invoke } from '@tauri-apps/api/core';
import { SearchQuery, SearchResultItem, SearchHistoryEntry } from './searchTypes';
import { SearchCache } from './searchCache';

class SearchService {
  private cache: SearchCache;
  private debounceTimer: number | NodeJS.Timeout | null = null;
  private currentRequestId: number = 0;

  constructor() {
    this.cache = new SearchCache(20, 10);
  }

  async search(query: SearchQuery, debounceMs: number = 200): Promise<SearchResultItem[]> {
    this.currentRequestId++;
    const requestId = this.currentRequestId;
    
    const cacheKey = JSON.stringify(query);
    const cached = this.cache.get(cacheKey);
    
    if (cached) {
      return cached;
    }

    // Debounce the actual backend call
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer as number);
    }

    return new Promise((resolve, reject) => {
      this.debounceTimer = setTimeout(async () => {
        // If a newer request was made during the wait, cancel this one
        if (requestId !== this.currentRequestId) {
          resolve([]);
          return;
        }

        try {
          const results = await invoke<SearchResultItem[]>('vault.search', { query });
          
          if (requestId !== this.currentRequestId) {
            resolve([]);
            return;
          }
          
          this.cache.set(cacheKey, results);
          resolve(results);
        } catch (error) {
          console.error('Search error:', error);
          if (requestId === this.currentRequestId) {
            reject(error);
          } else {
            resolve([]);
          }
        }
      }, debounceMs);
    });
  }

  getHistory(): SearchHistoryEntry[] {
    return this.cache.getHistory();
  }
  
  addToHistory(entry: SearchHistoryEntry): void {
    this.cache.addToHistory(entry);
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const searchService = new SearchService();
