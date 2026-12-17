import { resetBrowserModeNotice } from '@/components/common/BrowserModeNotice';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ArchiveRestore, Bell, MonitorSmartphone, CalendarClock, Database, Info, Monitor, Moon, Palette, ShieldCheck, Smartphone, Sun, Tags, TriangleAlert } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Card } from '@/components/common/Card';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { useToast } from '@/components/common/Toast';
import { useSettings } from '@/hooks/useData';
import { setThemePreference, useTheme, type ThemePreference } from '@/hooks/useTheme';
import { setSetting } from '@/services/settingsService';
import { clearAllData } from '@/services/storageService';
import { setLastBackupAt } from '@/services/backupService';
import type { DateFormat, TimeFormat } from '@/types/settings';
import { APP_NAME, APP_VERSION } from '@/utils/appInfo';
import { CategoryManager } from './CategoryManager';
import { StorageInfo } from './StorageInfo';
import { InstallInfo } from './InstallInfo';
import { NotificationSettings } from './NotificationSettings';
import { BackupSettings } from './BackupSettings';
import { CompatibilityInfo } from './CompatibilityInfo';

const THEME_OPTIONS: ReadonlyArray<SegmentOption<ThemePreference>> = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
];

const DATE_FORMAT_OPTIONS: ReadonlyArray<SegmentOption<DateFormat>> = [
  { value: 'dd/MM/yyyy', label: '31/12/2026' },
  { value: 'MM/dd/yyyy', label: '12/31/2026' },
  { value: 'yyyy-MM-dd', label: '2026-12-31' },
];

const TIME_FORMAT_OPTIONS: ReadonlyArray<SegmentOption<TimeFormat>> = [
  { value: '24h', label: '24 horas' },
  { value: '12h', label: '12 horas' },
];

function Section({ icon: Icon, title, id, children }: { icon: LucideIcon; title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="mb-6 scroll-mt-6">
      <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {title}
      </h2>
      <Card className="divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">{children}</Card>
    </section>
  );
}

function Row({ label, description, children }: { label: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {description && <p className="text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** Zona horaria del dispositivo (la que usa la app para interpretar fechas y horas). */
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Hora local del dispositivo';

export default function SettingsPage() {
  const { preference, setPreference } = useTheme();
  const settings = useSettings();
  const toast = useToast();
  const [confirmClear, setConfirmClear] = useState(false);
  const { hash } = useLocation();

  // Enlaces a una sección concreta (p. ej. /configuracion#copias desde el aviso de modo temporal).
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  const clearEverything = async () => {
    try {
      await clearAllData();
      setThemePreference('system');
      setLastBackupAt(null);
      resetBrowserModeNotice();
      toast({ message: 'Se borraron todos los datos' });
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : 'No se pudieron borrar los datos.', tone: 'error' });
    }
    setConfirmClear(false);
  };

  return (
    <>
      <PageHeader title="Configuración" />

      <Section icon={Palette} title="Apariencia">
        <Row label="Tema" description="Elige el aspecto de la aplicación.">
          <div className="sm:w-80">
            <SegmentedControl label="Tema" options={THEME_OPTIONS} value={preference} onChange={setPreference} fullWidth />
          </div>
        </Row>
      </Section>

      <Section icon={CalendarClock} title="Fecha y hora">
        <Row label="Formato de fecha">
          <div className="sm:w-96">
            <SegmentedControl
              label="Formato de fecha"
              options={DATE_FORMAT_OPTIONS}
              value={settings.dateFormat}
              onChange={(v) => void setSetting('dateFormat', v)}
              fullWidth
            />
          </div>
        </Row>
        <Row label="Formato de hora">
          <div className="sm:w-64">
            <SegmentedControl
              label="Formato de hora"
              options={TIME_FORMAT_OPTIONS}
              value={settings.timeFormat}
              onChange={(v) => void setSetting('timeFormat', v)}
              fullWidth
            />
          </div>
        </Row>
        <Row
          label="Zona horaria"
          description="Las horas son de reloj: un recordatorio a las 09:00 suena a las 09:00 de la zona en la que estés, también si viajas."
        >
          <span className="text-sm text-slate-500 dark:text-slate-400">{TIME_ZONE}</span>
        </Row>
      </Section>

      <Section icon={Bell} title="Notificaciones">
        <NotificationSettings />
      </Section>

      <Section icon={Tags} title="Categorías">
        <CategoryManager />
      </Section>

      <Section icon={ArchiveRestore} title="Copias de seguridad" id="copias">
        <BackupSettings />
      </Section>

      <Section icon={Smartphone} title="Instalación y uso sin conexión" id="instalacion">
        <InstallInfo />
      </Section>

      <Section icon={Database} title="Almacenamiento">
        <StorageInfo />
      </Section>

      <Section icon={ShieldCheck} title="Privacidad">
        <Row
          label="Tus datos se quedan en este dispositivo"
          description="Se guardan en la base de datos local del navegador (IndexedDB). Sin cuentas, sin servidores y sin analíticas."
        />
      </Section>

      <Section icon={MonitorSmartphone} title="Compatibilidad de este navegador" id="compatibilidad">
        <CompatibilityInfo />
      </Section>

      <Section icon={Info} title="Información">
        <Row label="Aplicación">
          <span className="text-sm text-slate-500 dark:text-slate-400">{APP_NAME}</span>
        </Row>
        <Row label="Versión">
          <span className="text-sm tabular-nums text-slate-500 dark:text-slate-400">{APP_VERSION}</span>
        </Row>
      </Section>

      <Section icon={TriangleAlert} title="Zona de peligro">
        <Row label="Borrar todos los datos" description="Elimina recordatorios, categorías personalizadas y ajustes de este dispositivo.">
          <Button variant="danger" onClick={() => setConfirmClear(true)}>
            Borrar todo
          </Button>
        </Row>
      </Section>

      <ConfirmDialog
        open={confirmClear}
        title="¿Borrar todos los datos?"
        message="Se eliminarán de forma permanente todos los recordatorios, el historial, las categorías personalizadas y los ajustes guardados en este dispositivo. Esta acción no se puede deshacer."
        confirmLabel="Borrar todo"
        destructive
        requireText="BORRAR"
        onConfirm={clearEverything}
        onCancel={() => setConfirmClear(false)}
      />
    </>
  );
}
