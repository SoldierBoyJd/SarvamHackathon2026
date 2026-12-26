import React from 'react';
import { create } from 'zustand';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'success' | 'info' | 'warning';
}

interface ToastStore {
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  pushToast: (message, tone = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3600);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 right-4 z-50 flex max-w-sm flex-col gap-2 md:bottom-6 md:right-6"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="animate-calm-enter pointer-events-auto flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-medium)] bg-[var(--bg-surface-elevated)] px-4 py-3 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
        >
          {toast.tone === 'success' && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-sage)]" />
          )}
          {toast.tone === 'warning' && (
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--accent-ochre)]" />
          )}
          {(!toast.tone || toast.tone === 'info') && (
            <Info className="h-4 w-4 shrink-0 text-[var(--accent-terracotta)]" />
          )}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissToast(toast.id)}
            className="rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-warm)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};

