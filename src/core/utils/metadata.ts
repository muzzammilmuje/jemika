export const parseTags = (tagsJson?: string | null): string[] => {
    if (!tagsJson) return [];
    try {
        const parsed = JSON.parse(tagsJson);
        if (Array.isArray(parsed) && parsed.every(t => typeof t === 'string')) {
            return parsed;
        }
    } catch (e) {
        console.warn('Failed to parse tags:', e);
    }
    return [];
};

export const parseCustomMetadata = (metadataJson?: string | null): Record<string, string> => {
    if (!metadataJson) return {};
    try {
        const parsed = JSON.parse(metadataJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            // Ensure values are strings for simple rendering, or allow any?
            // "store arbitrary key-value metadata"
            // For now, let's cast everything to strings for the UI
            const stringifiedRecord: Record<string, string> = {};
            for (const key in parsed) {
                if (typeof parsed[key] === 'string') {
                    stringifiedRecord[key] = parsed[key];
                } else {
                    stringifiedRecord[key] = JSON.stringify(parsed[key]);
                }
            }
            return stringifiedRecord;
        }
    } catch (e) {
        console.warn('Failed to parse custom metadata:', e);
    }
    return {};
};
