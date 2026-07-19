import { SearchResultItem, SearchHistoryEntry } from './searchTypes';

export class SearchCache {
  private cache: Map<string, SearchResultItem[]> = new Map();
  private history: SearchHistoryEntry[] = [];
  private maxCacheSize: number;
  private maxHistorySize: number;

  constructor(maxCacheSize = 20, maxHistorySize = 10) {
    this.maxCacheSize = maxCacheSize;
    this.maxHistorySize = maxHistorySize;
  }

  get(key: string): SearchResultItem[] | undefined {
    if (this.cache.has(key)) {
      const value = this.cache.get(key)!;
      // LRU behavior: move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
      return value;
    }
    return undefined;
  }

  set(key: string, results: SearchResultItem[]): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxCacheSize) {
      // Remove oldest (first item in Map)
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, results);
  }

  getHistory(): SearchHistoryEntry[] {
    return [...this.history];
  }

  addToHistory(entry: SearchHistoryEntry): void {
    // Check if query already exists, remove it if so
    this.history = this.history.filter(h => h.query !== entry.query);
    this.history.unshift(entry);
    
    if (this.history.length > this.maxHistorySize) {
      this.history = this.history.slice(0, this.maxHistorySize);
    }
  }

  clear(): void {
    this.cache.clear();
  }
}
