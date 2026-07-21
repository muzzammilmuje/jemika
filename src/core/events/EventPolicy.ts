export interface EventPolicy {
    mode: 'immediate' | 'debounce' | 'throttle';
    interval?: number; // in milliseconds
}

// Registry for configuring event behaviors globally
export const eventPolicies: Record<string, EventPolicy> = {
    // ── Vault filesystem events ────────────────────────────────────────────
    'file:changed':     { mode: 'debounce', interval: 500 },
    'research:progress':{ mode: 'throttle', interval: 1000 },
    'plugin:error':     { mode: 'immediate' },
    'FileModified':     { mode: 'debounce', interval: 500 },
    'MetadataUpdated':  { mode: 'debounce', interval: 200 },

    // ── PDF streaming events (Sprint 23) ──────────────────────────────────
    // range-request fires very frequently (dozens per page render), so we
    // throttle it to avoid flooding listeners like toast queues.
    'pdf:range-request':   { mode: 'throttle', interval: 500 },
    // Errors and completion fire rarely; emit them immediately so the UI
    // can react without artificial delay.
    'pdf:stream-error':    { mode: 'immediate' },
    'pdf:stream-complete': { mode: 'immediate' },

    // ── Embedding events (Sprint 24) ────────────────────────────────────
    'embedding:queued':    { mode: 'immediate' },
    'embedding:started':   { mode: 'immediate' },
    'embedding:completed': { mode: 'immediate' },
    'embedding:cancelled': { mode: 'immediate' },
    'embedding:error':     { mode: 'immediate' },
};

export function getEventPolicy(eventType: string): EventPolicy {
    return eventPolicies[eventType] || { mode: 'immediate' };
}
