import { useCallback, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { db } from '@/database/db';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/Toast';
import {
  getPersistenceState,
  getStorageUsage,
  requestPersistentStorage,
  type PersistenceState,
  type StorageUsage,
} from '@/services/storageService';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

const PERSISTENCE_TEXT: Record<PersistenceState, string> = {
  persisted: 'El navegador no borrará estos datos aunque falte espacio.',
  'not-persisted':
    'El navegador podría borrar los datos si el dispositivo se queda sin espacio. Instalar la app en la pantalla de inicio y hacer copias de seguridad reduce el riesgo.',
  unsupported: 'Este navegador no permite consultar la persistencia. Haz copias de seguridad periódicas.',
};

export function StorageInfo() {
  const toast = useToast();
  const [state, setState] = useState<PersistenceState | null>(null);
  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const counts = useLiveQuery(async () => ({
    reminders: await db.reminders.count(),
    categories: await db.categories.count(),
  }));

  const refresh = useCallback(async () => {
    setState(await getPersistenceState());
    setUsage(await getStorageUsage());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, counts]);

  const request = async () => {
    const result = await requestPersistentStorage();
    setState(result);
    toast(
      result === 'persisted'
        ? { message: 'Almacenamiento persistente activado' }
        : { message: 'El navegador no lo concedió por ahora. Se suele conceder al instalar la app.', tone: 'error' },
    );
  };

  const Icon = state === 'persisted' ? ShieldCheck : ShieldAlert;

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <Icon
          aria-hidden="true"
          className={state === 'persisted' ? 'mt-0.5 h-5 w-5 shrink-0 text-emerald-600' : 'mt-0.5 h-5 w-5 shrink-0 text-amber-500'}
        />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {state === 'persisted' ? 'Almacenamiento persistente' : 'Almacenamiento no garantizado'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{state ? PERSISTENCE_TEXT[state] : 'Comprobando…'}</p>
        </div>
      </div>
      {state === 'not-persisted' && (
        <Button size="sm" variant="secondary" onClick={() => void request()}>
          Solicitar almacenamiento persistente
        </Button>
      )}
      <p className="text-sm text-slate-500 dark:text-slate-400">
        {counts ? `${counts.reminders} recordatorios · ${counts.categories} categorías` : '…'}
        {usage && usage.quota > 0 && ` · ${formatBytes(usage.usage)} usados`}
      </p>
    </div>
  );
}
