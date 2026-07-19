import { useState, useEffect } from 'react';
import { useAppStore } from '../../core/store/appStore';
import { useShallow } from 'zustand/react/shallow';
import { ChevronDown } from 'lucide-react';
import { sidebarRegistry, SidebarItem } from '../../plugins/SidebarRegistry';

export const Sidebar = () => {
    const { 
        vaultName = "", 
        closeVault,
    } = useAppStore(
        useShallow(state => ({
            vaultName: state.activeVault?.id ? state.globalConfig?.recent_vaults?.find?.(v => v.id === state.activeVault?.id)?.name || "Unknown Vault" : "",
            closeVault: state.closeVault
        }))
    );
    
    
    const [pluginItems, setPluginItems] = useState<SidebarItem[]>([]);
    
    // We will initialize the active panel to the first top panel we find (likely explorer)
    const [activePanelId, setActivePanelId] = useState<string | null>(null);

    useEffect(() => {
        const updateItems = () => {
            const items = sidebarRegistry.getItems();
            setPluginItems(items);
            if (!activePanelId && items.length > 0) {
                // Find first panel component in top items
                const firstPanel = items.find(i => i.position === 'top' && i.panelComponent);
                if (firstPanel) setActivePanelId(firstPanel.id);
            }
        };
        updateItems();
        return sidebarRegistry.subscribe(updateItems);
    }, [activePanelId]);

    const topItems = pluginItems.filter(i => i.position === 'top');
    const bottomItems = pluginItems.filter(i => i.position === 'bottom');

    return (
        <div className="w-full h-full bg-neutral-900 border-r border-neutral-800 flex flex-col relative">
            <div 
                className="p-4 border-b border-neutral-800 flex items-center justify-between cursor-pointer hover:bg-neutral-800 transition-colors"
                onClick={() => closeVault()}
                title="Switch Vault"
            >
                <div className="flex flex-col min-w-0">
                    <span className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider mb-0.5">Current Vault</span>
                    <span className="font-medium text-neutral-200 truncate">{vaultName}</span>
                </div>
                <ChevronDown size={16} className="text-neutral-500 flex-shrink-0 ml-2" />
            </div>

            {/* Sidebar Tab Icons (if there are multiple panels) */}
            <div className="flex border-b border-neutral-800">
                {topItems.map(item => (
                    <div
                        key={item.id}
                        className={`p-2 cursor-pointer transition-colors flex-1 flex justify-center border-b-2 ${activePanelId === item.id ? 'border-blue-500 text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-300 hover:bg-neutral-800'}`}
                        onClick={() => {
                            if (item.panelComponent) {
                                setActivePanelId(item.id);
                            } else if (item.onClick) {
                                item.onClick();
                            }
                        }}
                        title={item.title}
                    >
                        {item.icon}
                    </div>
                ))}
            </div>

            {/* Active Panel Area */}
            <div className="flex-1 overflow-y-auto">
                {activePanelId && pluginItems.find(p => p.id === activePanelId)?.panelComponent}
            </div>

            {/* Bottom Menu */}
            <div className="border-t border-neutral-800 flex flex-col">
                {bottomItems.map(item => (
                    <div 
                        key={item.id}
                        className="px-4 py-3 cursor-pointer hover:bg-neutral-800 flex items-center gap-3 text-neutral-400 hover:text-blue-400 transition-colors"
                        onClick={() => {
                            if (item.panelComponent) {
                                setActivePanelId(item.id);
                            } else if (item.onClick) {
                                item.onClick();
                            }
                        }}
                        title={item.title}
                    >
                        <div className="w-[18px] h-[18px] flex items-center justify-center">{item.icon}</div>
                        <span className="text-sm font-medium">{item.title}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};
