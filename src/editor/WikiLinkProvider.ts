export interface WikiLinkProvider {
    /**
     * Autocompletes a query, returning a list of path/filename suggestions.
     */
    autocomplete(query: string): Promise<{ path: string, filename: string }[]>;

    /**
     * Previews the content of a file for hover tooltips.
     */
    preview(path: string): Promise<{ metadata: any, snippet: string | null }>;

    /**
     * Gets a list of headings inside a file for autocomplete.
     */
    headings(path: string): Promise<string[]>;

    /**
     * Checks if a resolved path exists.
     */
    exists(path: string): Promise<boolean>;
}
