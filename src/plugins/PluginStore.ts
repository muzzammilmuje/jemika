import { create } from 'zustand';
import { RuntimePlugin } from './PluginTypes';

interface PluginStoreState {
    plugins: RuntimePlugin[];
    setPlugins: (plugins: RuntimePlugin[]) => void;
    updatePluginState: (id: string, updates: Partial<RuntimePlugin>) => void;
    removePlugin: (id: string) => void;
}

export const usePluginStore = create<PluginStoreState>((set) => ({
    plugins: [],
    
    setPlugins: (plugins) => set({ plugins }),
    
    updatePluginState: (id, updates) => set((state) => ({
        plugins: state.plugins.map(p => p.id === id ? { ...p, ...updates } : p)
    })),
    
    removePlugin: (id) => set((state) => ({
        plugins: state.plugins.filter(p => p.id !== id)
    }))
}));
