import React, { useState, useEffect } from 'react';
import { useAppStore } from '../core/store/appStore';
import { pdfService } from './PDFService';
import { List, ChevronRight, ChevronDown } from 'lucide-react';

interface OutlineNode {
    title: string;
    bold: boolean;
    italic: boolean;
    color: Uint8ClampedArray;
    dest: string | any[];
    url: string;
    unsafeUrl: string;
    items: OutlineNode[];
}

const OutlineItem: React.FC<{ item: OutlineNode, fileId: string }> = ({ item, fileId }) => {
    const [expanded, setExpanded] = useState(false);

    const handleClick = async () => {
        if (item.dest) {
            // Navigate to destination
            const doc = (pdfService as any).documentCache.get(fileId);
            if (doc) {
                let dest = item.dest;
                if (typeof dest === 'string') {
                    dest = await doc.getDestination(dest);
                }
                if (dest && Array.isArray(dest)) {
                    try {
                        const pageIndex = await doc.getPageIndex(dest[0]);
                        // Scroll to pageIndex + 1
                        const canvas = document.querySelectorAll('canvas')[pageIndex];
                        if (canvas) {
                            canvas.scrollIntoView({ behavior: 'smooth' });
                        }
                        // Update state
                        pdfService.onPageChanged(fileId, pageIndex + 1);
                    } catch (e) {
                        console.error("Failed to navigate to outline destination", e);
                    }
                }
            }
        } else if (item.items && item.items.length > 0) {
            setExpanded(!expanded);
        }
    };

    return (
        <div className="pl-4">
            <div 
                className="flex items-center py-1 cursor-pointer hover:bg-neutral-800 rounded px-1 transition-colors group"
                onClick={handleClick}
            >
                <div className="w-4 h-4 mr-1 flex items-center justify-center text-neutral-500">
                    {item.items && item.items.length > 0 && (
                        <div onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}>
                            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </div>
                    )}
                </div>
                <span className={`text-xs truncate ${item.bold ? 'font-bold' : ''} ${item.italic ? 'italic' : ''} text-neutral-300 group-hover:text-blue-400`} title={item.title}>
                    {item.title}
                </span>
            </div>
            {expanded && item.items && item.items.length > 0 && (
                <div className="ml-2 border-l border-neutral-800">
                    {item.items.map((child, i) => (
                        <OutlineItem key={i} item={child} fileId={fileId} />
                    ))}
                </div>
            )}
        </div>
    );
};

export const PDFOutlinePanel = () => {
    const { activeFile } = useAppStore();
    const [outline, setOutline] = useState<OutlineNode[]>([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let isMounted = true;
        
        if (!activeFile || activeFile.extension !== 'pdf') {
            setOutline([]);
            return;
        }

        setLoading(true);
        
        // Wait for PDF to be loaded in viewer
        const loadOutline = async () => {
            try {
                // Ensure document is loaded
                await pdfService.openDocument(activeFile);
                if (!isMounted) return;
                
                const data = await pdfService.getOutline(activeFile.id);
                if (isMounted) setOutline(data);
            } catch (e) {
                console.error("Failed to load outline", e);
            } finally {
                if (isMounted) setLoading(false);
            }
        };

        // Delay slightly to let the viewer mount and load first if opened simultaneously
        setTimeout(loadOutline, 500);

        return () => { isMounted = false; };
    }, [activeFile]);

    if (!activeFile || activeFile.extension !== 'pdf') {
        return null; // Hide gracefully if not PDF
    }

    if (loading) {
        return (
            <div className="w-full h-full p-4 flex items-center justify-center text-neutral-500 text-xs">
                Loading outline...
            </div>
        );
    }

    if (outline.length === 0) {
        return null; // Hide gracefully if no outline exists
    }

    return (
        <div className="w-full h-full bg-[#1e1e1e] flex flex-col overflow-hidden">
            <div className="flex-shrink-0 p-3 border-b border-neutral-800 flex items-center text-neutral-300 font-medium text-xs uppercase tracking-wider">
                <List size={14} className="mr-2" />
                Outline
            </div>
            <div className="flex-1 overflow-auto custom-scrollbar p-2">
                <div className="-ml-4">
                    {outline.map((item, i) => (
                        <OutlineItem key={i} item={item} fileId={activeFile.id} />
                    ))}
                </div>
            </div>
        </div>
    );
};
