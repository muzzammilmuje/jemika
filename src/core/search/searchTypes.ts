export interface SearchFilters {
  tags?: string[];
  folders?: string[];
  metadata?: Record<string, string>;
}

export interface SearchPagination {
  limit: number;
  offset: number;
}

export interface SearchQuery {
  text?: string;
  filters?: SearchFilters;
  pagination?: SearchPagination;
  sorting?: string;
}

export interface SearchResultItem {
  id: string;
  path: string;
  filename: string;
  extension: string | null;
  file_size: number;
  created_at: string | null;
  modified_at: string | null;
  mime_type: string | null;
  is_hidden: boolean;
  is_readonly: boolean;
  is_directory: boolean;
  tags?: string | null;
  custom_metadata?: string | null;
  word_count?: number | null;
  reading_time?: number | null;
  link_count?: number | null;
  snippet?: string;
}

export interface SearchHistoryEntry {
  query: string;
  timestamp: number;
  resultCount: number;
}
