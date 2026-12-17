import { db } from '@/database/db';
import { DATE_FORMATS, DEFAULT_SETTINGS, NOTIFY_LEADS, TIME_FORMATS, type AppSettings, type SettingRecord } from '@/types/settings';
import { isValidTime } from '@/utils/dates';

export const SETTING_VALIDATORS: { [K in keyof AppSettings]: (v: unknown) => v is AppSettings[K] } = {
  dateFormat: (v): v is AppSettings['dateFormat'] => DATE_FORMATS.includes(v as AppSettings['dateFormat']),
  timeFormat: (v): v is AppSettings['timeFormat'] => TIME_FORMATS.includes(v as AppSettings['timeFormat']),
  notificationsEnabled: (v): v is boolean => typeof v === 'boolean',
  notifyLeadMinutes: (v): v is AppSettings['notifyLeadMinutes'] => NOTIFY_LEADS.includes(v as AppSettings['notifyLeadMinutes']),
  allDayAlertTime: (v): v is string => isValidTime(v),
};

/** Combina los valores guardados con los predeterminados, ignorando valores no válidos. */
export function mergeSettings(records: readonly SettingRecord[]): AppSettings {
  const result: AppSettings = { ...DEFAULT_SETTINGS };
  for (const rec of records) {
    const key = rec.key as keyof AppSettings;
    if (key in SETTING_VALIDATORS && SETTING_VALIDATORS[key](rec.value)) {
      (result as unknown as Record<string, unknown>)[key] = rec.value;
    }
  }
  return result;
}

export async function getSettings(): Promise<AppSettings> {
  return mergeSettings(await db.settings.toArray());
}

export async function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
  if (!SETTING_VALIDATORS[key](value)) throw new Error(`Valor no válido para ${key}`);
  await db.settings.put({ key, value } as SettingRecord);
}
