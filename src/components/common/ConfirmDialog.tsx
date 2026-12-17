import { useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Si se indica, hay que escribir este texto para habilitar la confirmación. */
  requireText?: string;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancelar',
  destructive = false,
  requireText,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const canConfirm = !busy && (!requireText || typed.trim().toUpperCase() === requireText.toUpperCase());

  const close = () => {
    setTyped('');
    onCancel();
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      setTyped('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      size="sm"
      alert
      footer={
        <>
          <Button variant="secondary" onClick={close} autoFocus>
            {cancelLabel}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={confirm} disabled={!canConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-slate-600 dark:text-slate-300">
        <div>{message}</div>
        {requireText && (
          <label className="block">
            <span className="mb-1.5 block font-medium text-slate-700 dark:text-slate-200">
              Escribe <strong>{requireText}</strong> para confirmar
            </span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              className="h-11 w-full rounded-xl bg-white px-3 text-base ring-1 ring-slate-300 focus:outline-none focus:ring-2 focus:ring-red-500 dark:bg-slate-950 dark:ring-slate-700"
            />
          </label>
        )}
      </div>
    </Dialog>
  );
}
