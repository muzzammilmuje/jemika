import React, { useEffect, useState, useRef, useCallback } from 'react';
import { ViewerProps } from '../plugins/FileViewerRegistry';
import { pdfService } from './PDFService';
import { AlertCircle, ZoomIn, ZoomOut, Maximize, RotateCcw } from 'lucide-react';

export const PDFViewer: React.FC<ViewerProps> = ({ file }) => {
    const [numPages, setNumPages] = useState<number>(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1.0);
    
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRefs = useRef<{ [key: number]: HTMLCanvasElement | null }>({});
    const documentLoadedRef = useRef<boolean>(false);
    const scrollDebounceRef = useRef<number | null>(null);

    useEffect(() => {
        let isMounted = true;
        setLoading(true);
        setError(null);
        documentLoadedRef.current = false;
        
        pdfService.openDocument(file)
            .then(doc => {
                if (!isMounted) return;
                setNumPages(doc.numPages);
                setLoading(false);
                documentLoadedRef.current = true;
                
                // Restore state
                const state = pdfService.getReadingState(file.id);
                setZoom(state.zoomLevel);
                
                // Initial render of first few pages
                renderVisiblePages();
            })
            .catch(err => {
                if (!isMounted) return;
                console.error(err);
                setError(err.toString());
                setLoading(false);
            });

        return () => { isMounted = false; };
    }, [file.id]);

    const renderPage = async (pageNumber: number) => {
        if (!documentLoadedRef.current) return;
        
        const canvas = canvasRefs.current[pageNumber];
        if (!canvas) return;

        // Skip if already rendered at current zoom
        // A more advanced implementation would cache zoom levels
        try {
            await pdfService.renderPage(file.id, pageNumber, canvas, zoom);
        } catch (e) {
            console.error(`Failed to render page ${pageNumber}`, e);
        }
    };

    const renderVisiblePages = useCallback(() => {
        if (!containerRef.current || !documentLoadedRef.current) return;
        
        // Simple heuristic: render page 1 to 5 initially
        // A real virtual scroller would check IntersectionObserver
        for (let i = 1; i <= Math.min(numPages, 5); i++) {
            renderPage(i);
        }
    }, [numPages, zoom, file.id]);

    useEffect(() => {
        if (numPages > 0) {
            renderVisiblePages();
        }
    }, [numPages, zoom, renderVisiblePages]);

    const handleScroll = () => {
        if (!containerRef.current) return;
        
        const scrollTop = containerRef.current.scrollTop;
        
        if (scrollDebounceRef.current) window.clearTimeout(scrollDebounceRef.current);
        scrollDebounceRef.current = window.setTimeout(() => {
            pdfService.saveReadingState(file.id, { scrollPosition: scrollTop });
            
            // Here we would find the current page based on scroll position 
            // and trigger pdfService.onPageChanged(file.id, currentPage)
            // and render newly visible pages.
        }, 200);
    };

    const handleSelection = () => {
        const text = pdfService.getSelection();
        if (text) {
            pdfService.onSelectionChanged(file.id, text);
        }
    };

    if (loading) {
        return (
            <div className="absolute inset-0 flex items-center justify-center text-neutral-500 bg-[#1e1e1e]">
                <div className="w-5 h-5 border-2 border-neutral-600 border-t-blue-500 rounded-full animate-spin"></div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-red-400 bg-[#1e1e1e]">
                <AlertCircle size={48} className="mb-4 text-red-500/80" />
                <p className="font-medium">Failed to load PDF</p>
                <p className="text-xs opacity-70 mt-2 font-mono bg-red-500/10 p-2 rounded max-w-lg truncate">{error}</p>
            </div>
        );
    }

    return (
        <div className="w-full h-full flex flex-col bg-[#2d2d2d] text-neutral-200 relative">
            <div className="flex-shrink-0 h-10 border-b border-neutral-800 bg-[#1e1e1e] flex items-center px-4 justify-between z-10 shadow-sm">
                <div className="text-sm font-medium opacity-80">{file.filename}</div>
                <div className="flex items-center space-x-1">
                    <button 
                        className="p-1.5 hover:bg-neutral-800 rounded transition-colors"
                        onClick={() => {
                            const newZoom = Math.max(0.5, zoom - 0.25);
                            setZoom(newZoom);
                            pdfService.saveReadingState(file.id, { zoomLevel: newZoom });
                        }}
                        title="Zoom Out"
                    >
                        <ZoomOut size={16} />
                    </button>
                    <span className="text-xs font-mono w-12 text-center opacity-70">{Math.round(zoom * 100)}%</span>
                    <button 
                        className="p-1.5 hover:bg-neutral-800 rounded transition-colors"
                        onClick={() => {
                            const newZoom = Math.min(3.0, zoom + 0.25);
                            setZoom(newZoom);
                            pdfService.saveReadingState(file.id, { zoomLevel: newZoom });
                        }}
                        title="Zoom In"
                    >
                        <ZoomIn size={16} />
                    </button>
                    <div className="w-px h-4 bg-neutral-700 mx-2"></div>
                    <button className="p-1.5 hover:bg-neutral-800 rounded transition-colors" title="Fit Width">
                        <Maximize size={16} />
                    </button>
                    <button className="p-1.5 hover:bg-neutral-800 rounded transition-colors" title="Rotate">
                        <RotateCcw size={16} />
                    </button>
                </div>
            </div>
            <div 
                ref={containerRef}
                className="flex-1 overflow-auto custom-scrollbar flex flex-col items-center py-6"
                onScroll={handleScroll}
                onMouseUp={handleSelection}
            >
                {Array.from(new Array(numPages), (_, index) => (
                    <div 
                        key={`page_${index + 1}`} 
                        className="mb-6 bg-white shadow-lg shadow-black/20"
                        style={{ minHeight: `${842 * zoom}px`, minWidth: `${595 * zoom}px` }} // A4 placeholder
                    >
                        <canvas 
                            ref={(el) => { canvasRefs.current[index + 1] = el; }}
                            className="block"
                        />
                    </div>
                ))}
            </div>
        </div>
    );
};
