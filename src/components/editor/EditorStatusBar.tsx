import { useAppStore } from "../../core/store/appStore";

export const EditorStatusBar = () => {
    const { activeFile, cursorCache } = useAppStore();

    if (!activeFile) return null;

    const words = (activeFile as any).word_count || 0;
    const chars = activeFile.file_size || 0; // rough approximation or we can count from actual content, but metadata is fine for now
    const readTime = (activeFile as any).reading_time || 0;

    return (
        <div className="flex items-center justify-between px-4 py-1.5 bg-[#151515] border-t border-neutral-800 text-[11px] text-neutral-500 font-medium select-none z-10 shrink-0">
            <div className="flex items-center space-x-4">
                <span className="hover:text-neutral-300 transition-colors cursor-default" title="Word count">
                    {words} words
                </span>
                <span className="hover:text-neutral-300 transition-colors cursor-default" title="Character count">
                    {chars} chars
                </span>
                <span className="hover:text-neutral-300 transition-colors cursor-default" title="Estimated reading time">
                    {readTime} min read
                </span>
            </div>
            
            <div className="flex items-center space-x-4">
                <span className="hover:text-neutral-300 transition-colors cursor-pointer" title="Document encoding">
                    UTF-8
                </span>
                <span className="hover:text-neutral-300 transition-colors cursor-pointer" title="Language mode">
                    Markdown
                </span>
                {cursorCache[activeFile.id] !== undefined && (
                    <span className="hover:text-neutral-300 transition-colors cursor-default" title="Cursor position">
                        Pos {cursorCache[activeFile.id]}
                    </span>
                )}
            </div>
        </div>
    );
};
