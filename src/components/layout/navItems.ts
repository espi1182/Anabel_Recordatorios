import { CalendarDays, House, ListChecks, Settings, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Solo coincide con la ruta exacta (necesario para "/"). */
  end?: boolean;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Inicio', icon: House, end: true },
  { to: '/calendario', label: 'Calendario', icon: CalendarDays },
  { to: '/recordatorios', label: 'Recordatorios', icon: ListChecks },
  { to: '/configuracion', label: 'Configuración', icon: Settings },
];
