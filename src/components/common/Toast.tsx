import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, BellRing, X } from 'lucide-react';
import { cn } from '@/utils/cn';

interface ToastOptions {
  message: string;
  /** 'reminder': aviso de un recordatorio que vence (se anuncia como alerta). */
  tone?: 'success' | 'error' | 'reminder';
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

const ToastContext = createContext<((t: ToastOptions) => void) | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const show = useCallback(
    (t: ToastOptions) => {
      const id = nextId.current++;
      // Máximo 3 avisos a la vez.
      setToasts((list) => [...list.slice(-2), { ...t, id }]);
      window.setTimeout(() => dismiss(id), t.durationMs ?? (t.action ? 6000 : 3500));
    },
    [dismiss],
  );

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 pl-4 pr-20 lg:bottom-6 lg:pr-4 lg:left-auto lg:right-6 lg:items-end"
      >
        {toasts.map((t) => {
          const Icon = t.tone === 'error' ? AlertCircle : t.tone === 'reminder' ? BellRing : CheckCircle2;
          return (
            <div
              key={t.id}
              role={t.tone === 'success' || !t.tone ? 'status' : 'alert'}
              className="animate-page-in pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-slate-100 dark:text-slate-900"
            >
              <Icon
                aria-hidden="true"
                className={cn('h-5 w-5 shrink-0', t.tone === 'error' ? 'text-red-400 dark:text-red-600' : t.tone === 'reminder' ? 'text-amber-300 dark:text-amber-600' : 'text-emerald-400 dark:text-emerald-600')}
              />
              <span className="min-w-0 flex-1">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    dismiss(t.id);
                  }}
                  className="shrink-0 rounded-lg px-2 py-1 font-semibold text-indigo-300 hover:bg-white/10 dark:text-indigo-600 dark:hover:bg-slate-900/10"
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Cerrar aviso"
                className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-white/10 dark:text-slate-500 dark:hover:bg-slate-900/10"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): (t: ToastOptions) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast debe usarse dentro de <ToastProvider>');
  return ctx;
}
