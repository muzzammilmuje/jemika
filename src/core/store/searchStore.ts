import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { SearchResultItem, SearchHistoryEntry } from '../search/searchTypes';
import { parseSearchInput } from '../search/queryParser';
import { searchService } from '../search/searchService';

interface SearchState {
  isSearchOpen: boolean;
  searchQuery: string;
  searchResults: SearchResultItem[];
  searchHistory: SearchHistoryEntry[];
  isSearching: boolean;
  searchError: string | null;
  selectedIndex: number;

  setSearchOpen: (open: boolean) => void;
  setSearchQuery: (query: string) => void;
  performSearch: (rawQuery: string) => Promise<void>;
  selectResult: (index: number) => void;
  clearSearch: () => void;
  rebuildIndex: () => Promise<void>;
}

export const useSearchStore = create<SearchState>((set, get) => ({
  isSearchOpen: false,
  searchQuery: '',
  searchResults: [],
  searchHistory: [],
  isSearching: false,
  searchError: null,
  selectedIndex: 0,

  setSearchOpen: (open: boolean) => {
    if (open) {
      set({ isSearchOpen: open, searchHistory: searchService.getHistory() });
    } else {
      set({ isSearchOpen: open });
    }
  },

  setSearchQuery: (query: string) => {
    set({ searchQuery: query });
  },

  performSearch: async (rawQuery: string) => {
    if (!rawQuery.trim()) {
      set({ searchResults: [], isSearching: false, searchError: null, selectedIndex: 0 });
      return;
    }

    set({ isSearching: true, searchError: null });
    
    try {
      const parsedQuery = parseSearchInput(rawQuery);
      const results = await searchService.search(parsedQuery);
      
      // Update history if we got results
      if (results.length > 0) {
        searchService.addToHistory({
          query: rawQuery,
          timestamp: Date.now(),
          resultCount: results.length,
        });
      }

      set({ 
        searchResults: results, 
        isSearching: false, 
        selectedIndex: 0,
        searchHistory: searchService.getHistory()
      });
    } catch (error: any) {
      set({ searchError: error.toString(), isSearching: false, searchResults: [] });
    }
  },

  selectResult: (index: number) => {
    const { searchResults } = get();
    if (index >= 0 && index < searchResults.length) {
      set({ selectedIndex: index });
    }
  },

  clearSearch: () => {
    set({ searchQuery: '', searchResults: [], searchError: null, selectedIndex: 0 });
  },

  rebuildIndex: async () => {
    try {
      set({ isSearching: true });
      await invoke('vault.rebuild_search_index');
      searchService.clearCache();
      set({ isSearching: false });
    } catch (error: any) {
      set({ searchError: error.toString(), isSearching: false });
    }
  }
}));
