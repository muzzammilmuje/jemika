import { ReactNode } from "react";
import { Disposable } from "./PluginTypes";

export interface SettingsPage {
    id: string;
    pluginId: string;
    title: string;
    icon?: ReactNode;
    component: ReactNode;
}

class SettingsRegistry {
    private pages: Map<string, SettingsPage> = new Map();
    private listeners: Set<() => void> = new Set();

    public registerPage(pluginId: string, page: Omit<SettingsPage, 'pluginId' | 'id'> & { id: string }): Disposable {
        const fullId = `${pluginId}:${page.id}`;
        this.pages.set(fullId, { ...page, pluginId, id: fullId });
        this.notify();

        return {
            dispose: () => {
                this.pages.delete(fullId);
                this.notify();
            }
        };
    }

    public getPages(): SettingsPage[] {
        return Array.from(this.pages.values());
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

export const settingsRegistry = new SettingsRegistry();
