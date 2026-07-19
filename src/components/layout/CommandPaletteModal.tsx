import { useEffect, useState, useRef } from "react";
import { commandRegistry, Command } from "../../commands/CommandRegistry";
import { Search, Command as CmdIcon } from "lucide-react";

export const CommandPaletteModal = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [commands, setCommands] = useState<Command[]>([]);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const handleOpen = () => {
            setIsOpen(true);
            setQuery("");
            setCommands(commandRegistry.getCommands());
            setSelectedIndex(0);
            setTimeout(() => inputRef.current?.focus(), 10);
        };
        
        window.addEventListener('open-command-palette', handleOpen);
        return () => window.removeEventListener('open-command-palette', handleOpen);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!isOpen) return;
            if (e.key === "Escape") {
                setIsOpen(false);
            } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex(i => Math.min(i + 1, filteredCommands.length - 1));
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex(i => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
                e.preventDefault();
                const cmd = filteredCommands[selectedIndex];
                if (cmd) {
                    cmd.execute();
                    setIsOpen(false);
                }
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    });

    if (!isOpen) return null;

    const filteredCommands = commands.filter(c => 
        c.label.toLowerCase().includes(query.toLowerCase()) || 
        (c.category && c.category.toLowerCase().includes(query.toLowerCase()))
    );

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-start justify-center pt-[15vh]">
            <div 
                className="bg-[#1e1e1e] border border-neutral-800 w-full max-w-xl rounded-xl shadow-2xl flex flex-col overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                <div className="flex items-center px-4 py-3 border-b border-neutral-800">
                    <CmdIcon size={18} className="text-neutral-500 mr-3" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={e => {
                            setQuery(e.target.value);
                            setSelectedIndex(0);
                        }}
                        placeholder="Type a command..."
                        className="bg-transparent border-none outline-none text-neutral-200 flex-1 placeholder:text-neutral-600"
                    />
                </div>
                
                <div className="max-h-[60vh] overflow-y-auto custom-scrollbar p-2">
                    {filteredCommands.length === 0 ? (
                        <div className="p-4 text-center text-neutral-500 text-sm">No commands found.</div>
                    ) : (
                        filteredCommands.map((cmd, i) => (
                            <div
                                key={cmd.id}
                                className={`flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer text-sm transition-colors ${i === selectedIndex ? 'bg-blue-600 text-white' : 'text-neutral-300 hover:bg-neutral-800'}`}
                                onClick={() => {
                                    cmd.execute();
                                    setIsOpen(false);
                                }}
                                onMouseEnter={() => setSelectedIndex(i)}
                            >
                                <div>
                                    {cmd.category && <span className="opacity-50 text-xs mr-2">{cmd.category}:</span>}
                                    {cmd.label}
                                </div>
                                {cmd.shortcut && (
                                    <div className={`text-xs px-1.5 py-0.5 rounded ${i === selectedIndex ? 'bg-blue-700' : 'bg-neutral-800'}`}>
                                        {cmd.shortcut}
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
                
                <div className="px-4 py-2 border-t border-neutral-800 text-xs text-neutral-500 bg-[#151515] flex justify-between">
                    <span>↑↓ to navigate</span>
                    <span>↵ to execute</span>
                    <span>esc to close</span>
                </div>
            </div>
            <div className="absolute inset-0 -z-10" onClick={() => setIsOpen(false)}></div>
        </div>
    );
};
