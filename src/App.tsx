import { useEffect } from 'react';
import "./App.css";
import "./wikilink.css";
import { PanelFactory } from "./components/layout/PanelFactory";
import { SettingsModal } from "./components/layout/SettingsModal";
import { SearchModal } from "./components/layout/SearchModal";
import { CommandPaletteModal } from "./components/layout/CommandPaletteModal";
import { QuickOpenModal } from "./components/layout/QuickOpenModal";
import { VaultSelector } from "./components/VaultSelector";
import { useAppStore } from "./core/store/appStore";
import { useSearchStore } from "./core/store/searchStore";
import { CoreModuleRegistry } from "./core/CoreModuleRegistry";
import { bootstrapExamplePlugin } from "./plugins/PluginBootstrapper";

import { pluginManager } from "./plugins/PluginManager";

// Initialize core modules (UI + Commands)
CoreModuleRegistry.initialize();

function App() {
  const { activeVault } = useAppStore();

  useEffect(() => {
    if (activeVault) {
      bootstrapExamplePlugin().then(() => {
        pluginManager.loadPlugins();
      });
    }
  }, [activeVault]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // If we have an active vault, Ctrl+N means New Note. If not, New Vault.
      const state = useAppStore.getState();
      
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (state.activeVault) {
            // New Note logic
            const config = state.globalConfig;
            const vault = config?.recent_vaults.find(v => v.id === state.activeVault?.id);
            if (vault) {
                let defaultLoc = config?.default_new_note_location === '/' ? '' : (config?.default_new_note_location || '');
                if (defaultLoc.startsWith('/')) defaultLoc = defaultLoc.slice(1);
                if (defaultLoc.startsWith('\\')) defaultLoc = defaultLoc.slice(1);
                const name = `Untitled Note ${Date.now()}.md`;
                state.createNode(defaultLoc, name, false);
            }
        } else if (!state.isLoading) {
            state.createVault();
        }
      }
      
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!state.isLoading) state.openVault();
      }

      // Close Tab
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        if (state.activeFile) {
            state.closeFile(state.activeFile.id);
        }
      }

      // Global Search
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (state.activeVault) {
            useSearchStore.getState().setSearchOpen(true);
        }
      }

      // Command Palette
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (state.activeVault) {
            // We will trigger Command Palette state
            window.dispatchEvent(new CustomEvent('open-command-palette'));
        }
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        if (state.activeVault) {
            // Trigger Quick Open
            window.dispatchEvent(new CustomEvent('open-quick-open'));
        }
      }

    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="w-full h-screen font-sans text-neutral-100 overflow-hidden bg-[#111111]">
      {activeVault ? <PanelFactory /> : <VaultSelector />}
      <SettingsModal />
      <SearchModal />
      <CommandPaletteModal />
      <QuickOpenModal />
    </div>
  );
}

export default App;
