import { ReactNode } from "react";
import { Disposable } from "./PluginTypes";

export interface SidebarItem {
    id: string;
    pluginId: string;
    icon: ReactNode;
    title: string;
    position?: "top" | "bottom";
    onClick?: () => void;
    panelComponent?: ReactNode;
}

class SidebarRegistry {
    private items: Map<string, SidebarItem> = new Map();
    private listeners: Set<() => void> = new Set();

    public registerItem(pluginId: string, item: Omit<SidebarItem, 'pluginId' | 'id'> & { id: string }): Disposable {
        const fullId = `${pluginId}:${item.id}`;
        this.items.set(fullId, { 
            ...item, 
            pluginId, 
            id: fullId,
            position: item.position || "top" 
        });
        this.notify();

        return {
            dispose: () => {
                this.items.delete(fullId);
                this.notify();
            }
        };
    }

    public getItems(): SidebarItem[] {
        return Array.from(this.items.values());
    }

    public subscribe(listener: () => void) {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    private notify() {
        this.listeners.forEach(l => l());
    }
}

export const sidebarRegistry = new SidebarRegistry();
