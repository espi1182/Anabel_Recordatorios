import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_REPEAT, type Reminder } from '@/types/reminder';
import { DEFAULT_SETTINGS } from '@/types/settings';
import { buildCompletionIndex } from '@/utils/occurrences';
import { computeAlerts } from './alerts';
import { numericId } from './nativeChannel';
import { markNotified, wasNotified } from './notifiedLog';

function reminder(partial: Partial<Reminder>): Reminder {
  return {
    id: 'r1',
    title: 'Médico',
    description: '',
    date: '2026-12-17',
    time: '10:00',
    categoryId: null,
    priority: 'medium',
    status: 'pending',
    repeat: DEFAULT_REPEAT,
    notes: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    completedAt: null,
    ...partial,
  };
}

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
const settings = { ...DEFAULT_SETTINGS };
const empty = buildCompletionIndex([]);

describe('cálculo de avisos', () => {
  it('avisa a la hora del recordatorio, dentro del intervalo (from, to]', () => {
    const list = [reminder({})];
    expect(computeAlerts(list, empty, at(17, 9), at(17, 10), settings)).toHaveLength(1);
    expect(computeAlerts(list, empty, at(17, 10), at(17, 11), settings)).toHaveLength(0); // ya pasó
    const [a] = computeAlerts(list, empty, at(17, 9), at(17, 11), settings);
    expect(a).toMatchObject({ key: 'r1@2026-12-17', fireAt: at(17, 10), title: 'Médico', body: 'Ahora (10:00)' });
  });

  it('aplica la antelación y el formato de hora', () => {
    const [a] = computeAlerts([reminder({ description: 'Revisión' })], empty, at(17, 0), at(18, 0), {
      ...settings,
      notifyLeadMinutes: 15,
      timeFormat: '12h',
    });
    expect(a.fireAt).toBe(at(17, 9, 45));
    expect(a.body).toBe('En 15 min (10:00 a. m.) · Revisión');
  });

  it('la antelación puede adelantar el aviso al día anterior', () => {
    const list = [reminder({ date: '2026-12-18', time: '00:15' })];
    const [a] = computeAlerts(list, empty, at(17, 23), at(18, 0), { ...settings, notifyLeadMinutes: 30 });
    expect(a.fireAt).toBe(at(17, 23, 45));
  });

  it('los de todo el día avisan a la hora configurada', () => {
    const [a] = computeAlerts([reminder({ time: null })], empty, at(17, 0), at(18, 0), {
      ...settings,
      allDayAlertTime: '08:30',
      notifyLeadMinutes: 60,
    });
    expect(a.fireAt).toBe(at(17, 8, 30));
    expect(a.body).toBe('Hoy, todo el día');
  });

  it('no avisa de lo completado; en series, de cada ocurrencia pendiente', () => {
    expect(computeAlerts([reminder({ status: 'completed' })], empty, at(17, 0), at(18, 0), settings)).toHaveLength(0);

    const daily = reminder({ date: '2026-12-15', repeat: { ...DEFAULT_REPEAT, frequency: 'daily' } });
    const index = buildCompletionIndex([
      { id: 'c', reminderId: 'r1', occurrenceDate: '2026-12-18', completedAt: '2026-12-17T00:00:00.000Z' },
    ]);
    const alerts = computeAlerts([daily], index, at(17, 0), at(20, 0), settings);
    expect(alerts.map((a) => a.key)).toEqual(['r1@2026-12-17', 'r1@2026-12-19']);
  });

  it('ordena por instante', () => {
    const list = [reminder({ id: 'b', time: '12:00' }), reminder({ id: 'a', time: '08:00' })];
    expect(computeAlerts(list, empty, at(17, 0), at(18, 0), settings).map((a) => a.reminderId)).toEqual(['a', 'b']);
  });
});

describe('registro de avisos mostrados', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  });

  it('no repite un aviso y purga los antiguos', () => {
    expect(markNotified('x', 1000)).toBe(true);
    expect(markNotified('x', 2000)).toBe(false);
    expect(wasNotified('x')).toBe(true);
    markNotified('y', 1000 + 4 * 24 * 3600 * 1000);
    expect(wasNotified('x')).toBe(false);
  });
});

describe('canal nativo', () => {
  it('genera ids numéricos estables y positivos', () => {
    const id = numericId('r1@2026-12-17');
    expect(id).toBe(numericId('r1@2026-12-17'));
    expect(id).not.toBe(numericId('r1@2026-12-18'));
    expect(id).toBeGreaterThan(0);
    expect(id).toBeLessThanOrEqual(2 ** 31 - 1);
  });
});
