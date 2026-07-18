import React, { useEffect } from 'react';
import "./App.css";
import { PanelFactory } from "./components/layout/PanelFactory";
import { VaultSelector } from "./components/VaultSelector";
import { useAppStore } from "./core/store/appStore";

function App() {
  const { activeVault, isLoading, createVault, openVault } = useAppStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (!isLoading) createVault();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        if (!isLoading) openVault();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLoading, createVault, openVault]);

  return (
    <div className="w-full h-screen font-sans text-neutral-100 overflow-hidden bg-[#111111]">
      {activeVault ? <PanelFactory /> : <VaultSelector />}
    </div>
  );
}

export default App;
