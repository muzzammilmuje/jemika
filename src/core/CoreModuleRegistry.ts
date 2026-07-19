import React from 'react';
import { sidebarRegistry } from '../plugins/SidebarRegistry';
import { settingsRegistry } from '../plugins/SettingsRegistry';
import { fileViewerRegistry } from '../plugins/FileViewerRegistry';

import { registerDefaultCommands } from '../commands/commands';
import { ExplorerPanel } from '../components/layout/ExplorerPanel';
import { SearchPanel } from '../components/layout/SearchPanel';
import { GeneralSettings } from '../components/layout/GeneralSettings';
import { VaultSettings } from '../components/layout/VaultSettings';
import { AISettings } from '../components/layout/AISettings';
import { PluginManagerUI } from '../components/settings/PluginManager';
import { Home, Settings as SettingsIcon, Share2, FolderOpen, Search, Plug, Cpu } from 'lucide-react';
import { useAppStore } from './store/appStore';
import { MarkdownViewer } from '../components/editor/MarkdownViewer';
import { PDFViewer } from '../pdf/PDFViewer';
import { PDFOutlinePanel } from '../pdf/PDFOutlinePanel';

export class CoreModuleRegistry {
    private static initialized = false;

    public static initialize() {
        if (this.initialized) return;
        
        try {
            this.registerCommands();
            this.registerSidebarPanels();
            this.registerSettingsPages();
            this.registerFileViewers();
            
            this.initialized = true;
            console.log("[CoreModuleRegistry] Initialized core modules successfully.");
        } catch (e) {
            console.error("[CoreModuleRegistry] Initialization failed:", e);
        }
    }

    private static registerCommands() {
        registerDefaultCommands();
    }

    private static registerFileViewers() {
        fileViewerRegistry.register({
            id: 'core.markdown-viewer',
            mimeTypes: ['text/markdown', 'text/plain', 'application/json', 'text/csv'],
            priority: 50,
            component: MarkdownViewer
        });

        fileViewerRegistry.register({
            id: 'core.pdf-viewer',
            mimeTypes: ['application/pdf'],
            priority: 50,
            component: PDFViewer
        });
    }

    private static registerSidebarPanels() {
        const coreId = 'core';

        sidebarRegistry.registerItem(coreId, {
            id: 'explorer',
            title: 'Explorer',
            icon: React.createElement(FolderOpen, { size: 20 }),
            position: 'top',
            panelComponent: React.createElement(ExplorerPanel)
        });

        sidebarRegistry.registerItem(coreId, {
            id: 'search',
            title: 'Search',
            icon: React.createElement(Search, { size: 20 }),
            position: 'top',
            panelComponent: React.createElement(SearchPanel)
        });

        sidebarRegistry.registerItem(coreId, {
            id: 'pdf-outline',
            title: 'Outline',
            icon: React.createElement(Share2, { size: 20 }), // Reusing an icon for outline temporarily
            position: 'top',
            panelComponent: React.createElement(PDFOutlinePanel)
        });

        sidebarRegistry.registerItem(coreId, {
            id: 'graph',
            title: 'Graph View',
            icon: React.createElement(Share2, { size: 20 }),
            position: 'bottom',
            onClick: () => {
                alert("Graph view is not fully implemented yet.");
            }
        });

        sidebarRegistry.registerItem(coreId, {
            id: 'settings',
            title: 'Settings',
            icon: React.createElement(SettingsIcon, { size: 20 }),
            position: 'bottom',
            onClick: () => {
                useAppStore.getState().setSettingsOpen(true);
            }
        });
        
        sidebarRegistry.registerItem(coreId, {
            id: 'home',
            title: 'Home',
            icon: React.createElement(Home, { size: 20 }),
            position: 'bottom',
            onClick: () => {
                useAppStore.getState().closeVault();
            }
        });
    }

    private static registerSettingsPages() {
        const coreId = 'core';

        settingsRegistry.registerPage(coreId, {
            id: 'general',
            title: 'General',
            icon: React.createElement(SettingsIcon, { size: 16 }),
            component: React.createElement(GeneralSettings)
        });

        settingsRegistry.registerPage(coreId, {
            id: 'vaults',
            title: 'Manage Vaults',
            icon: React.createElement(FolderOpen, { size: 16 }),
            component: React.createElement(VaultSettings)
        });
        
        settingsRegistry.registerPage('core', {
            id: 'ai-platform',
            title: 'AI Platform',
            icon: React.createElement(Cpu, { size: 16 }),
            component: React.createElement(AISettings)
        });


        settingsRegistry.registerPage(coreId, {
            id: 'plugins',
            title: 'Plugins',
            icon: React.createElement(Plug, { size: 16 }),
            component: React.createElement(PluginManagerUI)
        });
    }
}
