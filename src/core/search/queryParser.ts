import { SearchQuery, SearchFilters } from './searchTypes';

export function parseSearchInput(raw: string): SearchQuery {
  if (!raw || !raw.trim()) {
    return { text: '' };
  }

  const filters: SearchFilters = {
    tags: [],
    folders: [],
    metadata: {},
  };
  
  let textTerms: string[] = [];
  
  // Use a regex to extract tokens: quoted strings or non-space sequences
  const tokenRegex = /(?:[^\s"]+|"[^"]*")+/g;
  const tokens = raw.match(tokenRegex) || [];

  for (const token of tokens) {
    if (token.startsWith('tag:') || token.startsWith('tags:')) {
      const val = token.split(':')[1];
      if (val) filters.tags!.push(val);
    } else if (token.startsWith('folder:') || token.startsWith('path:')) {
      const val = token.split(':')[1];
      if (val) filters.folders!.push(val);
    } else if (token.startsWith('meta:') || token.startsWith('metadata:')) {
      const parts = token.split(':');
      if (parts.length >= 3) {
        const key = parts[1];
        const val = parts.slice(2).join(':');
        filters.metadata![key] = val;
      }
    } else if (token.startsWith('file:') || token.startsWith('filename:')) {
      const val = token.split(':')[1];
      if (val) textTerms.push(val);
    } else {
      // Keep quoted strings as-is (including quotes) or regular words
      textTerms.push(token);
    }
  }

  // Cleanup empty filter arrays
  if (filters.tags!.length === 0) delete filters.tags;
  if (filters.folders!.length === 0) delete filters.folders;
  if (Object.keys(filters.metadata!).length === 0) delete filters.metadata;

  return {
    text: textTerms.join(' '),
    filters: Object.keys(filters).length > 0 ? filters : undefined,
  };
}
