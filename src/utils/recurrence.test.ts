import { describe, expect, it } from 'vitest';
import { DEFAULT_REPEAT, type Reminder, type RepeatRule } from '@/types/reminder';
import {
  currentOccurrence,
  describeRepeat,
  isOccurrence,
  iterateOccurrences,
  nextOccurrences,
  occurrencesBetween,
} from './recurrence';
import { buildCompletionIndex, expandOccurrences, projectReminder } from './occurrences';
import { getCalendarRange } from './calendar';

const rule = (r: Partial<RepeatRule>): RepeatRule => ({ ...DEFAULT_REPEAT, ...r });

function reminder(partial: Partial<Reminder>): Reminder {
  return {
    id: 'r1',
    title: 't',
    description: '',
    date: '2026-12-01',
    time: null,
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

describe('generación de ocurrencias', () => {
  it('sin repetición: solo la fecha de inicio', () => {
    expect(nextOccurrences(DEFAULT_REPEAT, '2026-12-17', '2026-12-01', 5)).toEqual(['2026-12-17']);
    expect(nextOccurrences(DEFAULT_REPEAT, '2026-12-17', '2026-12-18', 5)).toEqual([]);
  });

  it('diaria y cada N días', () => {
    expect(nextOccurrences(rule({ frequency: 'daily' }), '2026-12-30', '2026-12-30', 4)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(nextOccurrences(rule({ frequency: 'custom', unit: 'day', interval: 3 }), '2026-12-01', '2026-12-05', 3)).toEqual([
      '2026-12-07',
      '2026-12-10',
      '2026-12-13',
    ]);
  });

  it('semanal en varios días, empezando a mitad de semana', () => {
    // 2026-12-16 es miércoles. Lunes, miércoles y viernes.
    const r = rule({ frequency: 'weekly', weekdays: [1, 3, 5] });
    expect(nextOccurrences(r, '2026-12-16', '2026-12-16', 5)).toEqual([
      '2026-12-16',
      '2026-12-18',
      '2026-12-21',
      '2026-12-23',
      '2026-12-25',
    ]);
  });

  it('semanal sin días elegidos usa el día de la fecha de inicio', () => {
    expect(nextOccurrences(rule({ frequency: 'weekly' }), '2026-12-17', '2026-12-17', 2)).toEqual(['2026-12-17', '2026-12-24']);
  });

  it('cada 2 semanas', () => {
    const r = rule({ frequency: 'custom', unit: 'week', interval: 2, weekdays: [2] }); // martes
    expect(nextOccurrences(r, '2026-12-01', '2026-12-01', 3)).toEqual(['2026-12-01', '2026-12-15', '2026-12-29']);
  });

  it('mensual el día 31: último día del mes sin arrastrar el ajuste', () => {
    expect(nextOccurrences(rule({ frequency: 'monthly' }), '2027-01-31', '2027-01-31', 4)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('anual el 29 de febrero', () => {
    expect(nextOccurrences(rule({ frequency: 'yearly' }), '2028-02-29', '2028-02-29', 3)).toEqual([
      '2028-02-29',
      '2029-02-28',
      '2030-02-28',
    ]);
  });

  it('respeta el número de repeticiones y la fecha de finalización', () => {
    const byCount = rule({ frequency: 'weekly', weekdays: [1, 3, 5], count: 4 });
    expect(nextOccurrences(byCount, '2026-12-16', '2026-12-16', 10)).toEqual([
      '2026-12-16',
      '2026-12-18',
      '2026-12-21',
      '2026-12-23',
    ]);
    // Aunque se empiece a buscar más tarde, el conteo sigue siendo desde el inicio.
    expect(nextOccurrences(byCount, '2026-12-16', '2026-12-22', 10)).toEqual(['2026-12-23']);

    const byDate = rule({ frequency: 'daily', endDate: '2026-12-19' });
    expect(occurrencesBetween(byDate, '2026-12-17', '2026-12-01', '2027-12-31')).toEqual([
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ]);
  });

  it('saltar a una fecha da lo mismo que recorrer desde el inicio', () => {
    const rules: RepeatRule[] = [
      rule({ frequency: 'daily', count: 400 }),
      rule({ frequency: 'custom', unit: 'day', interval: 5 }),
      rule({ frequency: 'weekly', weekdays: [0, 2, 6], count: 120 }),
      rule({ frequency: 'custom', unit: 'week', interval: 3, weekdays: [1, 4] }),
      rule({ frequency: 'monthly', endDate: '2031-06-30' }),
      rule({ frequency: 'custom', unit: 'month', interval: 5, count: 9 }),
      rule({ frequency: 'yearly' }),
    ];
    for (const r of rules) {
      for (const start of ['2026-01-31', '2026-12-16', '2028-02-29']) {
        const all = occurrencesBetween(r, start, start, '2032-12-31', 5000);
        for (const from of ['2026-06-15', '2027-03-01', '2029-11-30', '2031-01-01']) {
          const expected = all.filter((k) => k >= from).slice(0, 20);
          expect(nextOccurrences(r, start, from, 20).filter((k) => k <= '2032-12-31')).toEqual(expected);
        }
      }
    }
  });

  it('no repite fechas', () => {
    const keys = occurrencesBetween(rule({ frequency: 'weekly', weekdays: [1, 1, 3] }), '2026-12-01', '2026-12-01', '2027-12-31');
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('isOccurrence reconoce solo fechas válidas de la serie', () => {
    const r = rule({ frequency: 'weekly', weekdays: [1] });
    expect(isOccurrence(r, '2026-12-14', '2026-12-21')).toBe(true);
    expect(isOccurrence(r, '2026-12-14', '2026-12-22')).toBe(false);
    expect(isOccurrence(r, '2026-12-14', '2026-12-07')).toBe(false); // antes del inicio
    expect(isOccurrence(r, '2026-12-14', 'no-es-fecha')).toBe(false);
  });

  it('la serie infinita se puede recorrer de forma perezosa', () => {
    const it = iterateOccurrences(rule({ frequency: 'daily' }), '2026-01-01', '9999-12-01');
    expect(it.next().value).toBe('9999-12-01');
  });
});

describe('ocurrencia actual', () => {
  const daily = reminder({ date: '2026-12-01', time: '09:00', repeat: rule({ frequency: 'daily' }) });
  const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m);

  it('antes de la hora: la de hoy; después: hoy atrasada', () => {
    // Las ocurrencias pasadas sin completar no se acumulan: solo cuenta la última.
    expect(currentOccurrence(daily, (k) => k === '2026-12-16', at(8))).toBe('2026-12-17');
    expect(currentOccurrence(daily, () => false, at(8))).toBe('2026-12-16');
    expect(currentOccurrence(daily, () => false, at(10))).toBe('2026-12-17');
  });

  it('al completar la actual pasa a la siguiente, saltando las completadas por adelantado', () => {
    const done = new Set(['2026-12-17', '2026-12-18']);
    expect(currentOccurrence(daily, (k) => done.has(k), at(10))).toBe('2026-12-19');
  });

  it('una serie finita completada termina', () => {
    const finite = reminder({ date: '2026-12-15', repeat: rule({ frequency: 'daily', count: 2 }) });
    expect(currentOccurrence(finite, (k) => k === '2026-12-16', at(12))).toBeNull();
    expect(currentOccurrence(finite, () => false, at(12))).toBe('2026-12-16');
  });

  it('la vista de lista usa la ocurrencia actual y el estado del historial', () => {
    const index = buildCompletionIndex([
      { id: 'c1', reminderId: 'r1', occurrenceDate: '2026-12-17', completedAt: '2026-12-17T08:00:00.000Z' },
    ]);
    const view = projectReminder(daily, index, at(10));
    expect(view).toMatchObject({ date: '2026-12-18', occurrence: '2026-12-18', seriesStart: '2026-12-01', status: 'pending' });
  });

  it('el calendario muestra cada ocurrencia con su propio estado', () => {
    const index = buildCompletionIndex([
      { id: 'c1', reminderId: 'r1', occurrenceDate: '2026-12-16', completedAt: '2026-12-16T08:00:00.000Z' },
    ]);
    const views = expandOccurrences([daily], index, '2026-12-15', '2026-12-17');
    expect(views.map((v) => [v.date, v.status])).toEqual([
      ['2026-12-15', 'pending'],
      ['2026-12-16', 'completed'],
      ['2026-12-17', 'pending'],
    ]);
  });
});

describe('textos y calendario', () => {
  it('describe la regla', () => {
    expect(describeRepeat(rule({ frequency: 'daily' }), '2026-12-17')).toBe('Todos los días');
    expect(describeRepeat(rule({ frequency: 'weekly', weekdays: [1, 2, 3, 4, 5] }), '2026-12-17')).toBe(
      'Cada semana de lunes a viernes',
    );
    expect(describeRepeat(rule({ frequency: 'custom', unit: 'week', interval: 2, weekdays: [4, 1] }), '2026-12-17')).toBe(
      'Cada 2 semanas el lunes y jueves',
    );
    expect(describeRepeat(rule({ frequency: 'monthly', count: 6 }), '2027-01-31')).toBe(
      'Cada mes el día 31 (o el último día del mes), 6 veces',
    );
    expect(describeRepeat(rule({ frequency: 'yearly', endDate: '2030-12-17' }), '2026-12-17')).toBe(
      'Cada año el 17 de diciembre, hasta el 17/12/2030',
    );
  });

  it('rango del mes: semanas completas de lunes a domingo', () => {
    const r = getCalendarRange('month', '2026-12-17');
    expect(r.from).toBe('2026-11-30');
    expect(r.to).toBe('2027-01-03');
    expect(r.days.length % 7).toBe(0);
    expect(getCalendarRange('week', '2026-12-17')).toMatchObject({ from: '2026-12-14', to: '2026-12-20' });
    expect(getCalendarRange('day', '2026-12-17').days).toEqual(['2026-12-17']);
  });
});
