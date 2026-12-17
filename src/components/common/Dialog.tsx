import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * showModal() existe en todos los navegadores objetivo (Safari 15.4+, Firefox 98+, Chrome 37+).
 * Si faltara, el diálogo se abre como elemento normal: por encima de todo (z-index) y con un
 * fondo oscuro simulado, aunque sin bloquear el resto de la página.
 */
const NATIVE_MODAL = typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md';
  /** Rol de alerta para confirmaciones (lectores de pantalla). */
  alert?: boolean;
}

/**
 * Diálogo modal basado en <dialog> nativo: atrapa el foco, se cierra con Esc
 * y queda por encima del resto. En móvil aparece como hoja inferior.
 */
export function Dialog({ open, onClose, title, description, children, footer, size = 'md', alert = false }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      if (NATIVE_MODAL) el.showModal();
      else el.setAttribute('open', '');
    }
    if (!open && el.open) {
      if (typeof el.close === 'function') el.close();
      else el.removeAttribute('open');
    }
  }, [open]);

  // Bloquea el desplazamiento del fondo (iOS no lo hace solo).
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <dialog
      ref={ref}
      role={alert ? 'alertdialog' : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Clic en el fondo oscuro (fuera del contenido) cierra el diálogo.
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        'fixed inset-0 m-0 mt-auto max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-3xl bg-white p-0 text-slate-900 shadow-2xl',
        'sm:m-auto sm:rounded-3xl dark:bg-slate-900 dark:text-slate-100',
        'backdrop:bg-slate-950/50 backdrop:backdrop-blur-[2px]',
        'open:animate-dialog-in',
        size === 'sm' ? 'sm:max-w-md' : 'sm:max-w-lg',
        NATIVE_MODAL ? 'z-50' : 'z-[70] shadow-[0_0_0_100vmax_rgba(2,6,23,0.5)]',
      )}
    >
      {open && (
        <div className="flex max-h-[92vh] flex-col supports-[height:100dvh]:max-h-[92dvh]">
          <header className="flex items-start justify-between gap-4 px-5 pb-2 pt-5 sm:px-6">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="-mr-2 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </header>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 sm:px-6">{children}</div>}
          {footer && (
            <footer className="flex flex-col-reverse gap-2 border-t border-slate-100 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4 sm:flex-row sm:justify-end sm:px-6 sm:pb-5 dark:border-slate-800">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}
