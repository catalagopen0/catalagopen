import React from 'react';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warn';
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (!toasts.length) return null;

  const styles = {
    success: {
      wrap: 'bg-stone-900 text-white border-emerald-500/40',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
    },
    error: {
      wrap: 'bg-red-950 text-white border-red-500/40',
      icon: <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />,
    },
    warn: {
      wrap: 'bg-amber-950 text-white border-amber-500/40',
      icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
    },
    info: {
      wrap: 'bg-stone-900 text-white border-sky-500/40',
      icon: <Info className="w-4 h-4 text-sky-400 shrink-0" />,
    },
  };

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9998] flex flex-col gap-2 max-w-[calc(100vw-2rem)] sm:max-w-sm pointer-events-none"
    >
      {toasts.map((t) => {
        const cfg = styles[t.type];
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg text-xs font-medium transition-all ${cfg.wrap}`}
          >
            {cfg.icon}
            <span className="flex-1 leading-snug">{t.message}</span>
            <button
              onClick={() => onDismiss(t.id)}
              className="text-white/60 hover:text-white p-0.5 shrink-0"
              aria-label="Fechar aviso"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
