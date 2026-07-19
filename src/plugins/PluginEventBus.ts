export type EventCallback = (payload?: any) => void;

interface EventSubscription {
    pluginId: string;
    event: string;
    callback: EventCallback;
}

export class PluginEventBus {
    private listeners: Map<string, Set<EventSubscription>> = new Map();

    public subscribe(pluginId: string, event: string, callback: EventCallback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event)!.add({ pluginId, event, callback });
    }

    public emit(event: string, payload?: any) {
        const eventListeners = this.listeners.get(event);
        if (eventListeners) {
            eventListeners.forEach(sub => {
                try {
                    sub.callback(payload);
                } catch (err) {
                    console.error(`Error in event listener for plugin ${sub.pluginId}`, err);
                }
            });
        }
    }

    public removeByPlugin(pluginId: string) {
        for (const eventListeners of this.listeners.values()) {
            for (const sub of eventListeners) {
                if (sub.pluginId === pluginId) {
                    eventListeners.delete(sub);
                }
            }
        }
    }

    public unsubscribe(pluginId: string, event: string, callback: EventCallback) {
        const eventListeners = this.listeners.get(event);
        if (eventListeners) {
            for (const sub of eventListeners) {
                if (sub.pluginId === pluginId && sub.callback === callback) {
                    eventListeners.delete(sub);
                    break;
                }
            }
        }
    }
}

export const pluginEventBus = new PluginEventBus();
