import { useEffect } from 'react';
import "./App.css";
import "./wikilink.css";
import { PanelFactory } from "./components/layout/PanelFactory";
import { SettingsModal } from "./components/layout/SettingsModal";
import { SearchModal } from "./components/layout/SearchModal";
import { VaultSelector } from "./components/VaultSelector";
import { useAppStore } from "./core/store/appStore";
import { useSearchStore } from "./core/store/searchStore";

function App() {
  const { activeVault } = useAppStore();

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
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'p' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        if (state.activeVault) {
            useSearchStore.getState().setSearchOpen(true);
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
    </div>
  );
}

export default App;
