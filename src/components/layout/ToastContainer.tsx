import React from 'react';
import { useUIStore } from '../../core/store/uiStore';

export const ToastContainer: React.FC = () => {
    const { toasts, removeToast } = useUIStore();

    if (toasts.length === 0) return null;

    return (
        <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
            {toasts.map((toast) => (
                <div 
                    key={toast.id} 
                    className="pointer-events-auto flex items-center justify-between p-4 min-w-[300px] bg-[#1a1a1a] border border-[#333] rounded-lg shadow-xl text-sm"
                    onClick={() => removeToast(toast.id)}
                >
                    <div className="flex flex-col">
                        <span className="font-semibold text-neutral-100">{toast.title}</span>
                        {toast.message && (
                            <span className="text-neutral-400 mt-1">{toast.message}</span>
                        )}
                    </div>
                </div>
            ))}
        </div>
    );
};
