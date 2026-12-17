export type DateFormat = 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd';
export type TimeFormat = '24h' | '12h';
/** Minutos de antelación de los avisos. */
export type NotifyLead = 0 | 5 | 10 | 15 | 30 | 60;

/** Preferencias guardadas en la tabla `settings` (clave → valor). */
export interface AppSettings {
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  /** Avisos activados por el usuario (además hace falta el permiso del navegador). */
  notificationsEnabled: boolean;
  notifyLeadMinutes: NotifyLead;
  /** Hora del aviso de los recordatorios de "todo el día" ('HH:mm'). */
  allDayAlertTime: string;
}

export interface SettingRecord<K extends keyof AppSettings = keyof AppSettings> {
  key: K;
  value: AppSettings[K];
}

export const DEFAULT_SETTINGS: AppSettings = {
  dateFormat: 'dd/MM/yyyy',
  timeFormat: '24h',
  notificationsEnabled: false,
  notifyLeadMinutes: 0,
  allDayAlertTime: '09:00',
};

export const DATE_FORMATS: readonly DateFormat[] = ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd'];
export const TIME_FORMATS: readonly TimeFormat[] = ['24h', '12h'];
export const NOTIFY_LEADS: readonly NotifyLead[] = [0, 5, 10, 15, 30, 60];
