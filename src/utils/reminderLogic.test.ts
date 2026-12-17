import { describe, expect, it } from 'vitest';
import { DEFAULT_REPEAT, type Reminder } from '@/types/reminder';
import { computeStats, filterReminders, isOverdue } from './reminderLogic';
import { formatRelativeDate, formatTime, isValidDateKey } from './dates';

function make(partial: Partial<Reminder>): Reminder {
  return {
    id: Math.random().toString(36),
    title: 't',
    description: '',
    date: '2026-12-17',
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

// 17 dic 2026, 12:00 hora local
const NOW = new Date(2026, 11, 17, 12, 0);

describe('lógica de estados', () => {
  it('un recordatorio de todo el día de hoy no está atrasado hasta terminar el día', () => {
    expect(isOverdue(make({ time: null }), NOW)).toBe(false);
    expect(isOverdue(make({ time: '11:59' }), NOW)).toBe(true);
    expect(isOverdue(make({ time: '12:00' }), NOW)).toBe(false);
    expect(isOverdue(make({ date: '2026-12-16' }), NOW)).toBe(true);
    expect(isOverdue(make({ date: '2026-12-16', status: 'completed' }), NOW)).toBe(false);
  });

  it('calcula los contadores del inicio', () => {
    const list = [
      make({ time: '09:00' }), // hoy, atrasado
      make({ time: '18:00' }), // hoy, próximo
      make({ status: 'completed' }), // hoy, completado
      make({ date: '2026-12-20', status: 'postponed' }), // pendiente futuro
      make({ date: '2026-12-01' }), // atrasado
    ];
    expect(computeStats(list, NOW)).toEqual({ today: 3, pending: 4, completed: 1, overdue: 2 });
  });

  it('filtra y ordena', () => {
    const a = make({ title: 'a', time: '18:00' });
    const b = make({ title: 'b', time: null });
    const c = make({ title: 'c', date: '2026-12-18', time: '08:00', priority: 'urgent' });
    const d = make({ title: 'd', date: '2026-12-10', time: '08:00' });
    const list = [c, a, d, b];
    expect(filterReminders(list, 'all', NOW).map((r) => r.title)).toEqual(['d', 'b', 'a', 'c']);
    expect(filterReminders(list, 'today', NOW).map((r) => r.title)).toEqual(['b', 'a']);
    expect(filterReminders(list, 'upcoming', NOW).map((r) => r.title)).toEqual(['b', 'a', 'c']);
    expect(filterReminders(list, 'overdue', NOW).map((r) => r.title)).toEqual(['d']);
  });
});

describe('fechas', () => {
  it('valida fechas reales', () => {
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2026-02-29')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
  });

  it('formatea horas y fechas relativas', () => {
    expect(formatTime('00:05', '12h')).toBe('12:05 a. m.');
    expect(formatTime('13:30', '12h')).toBe('1:30 p. m.');
    expect(formatTime('13:30', '24h')).toBe('13:30');
    expect(formatRelativeDate('2026-12-17', NOW, 'dd/MM/yyyy')).toBe('Hoy');
    expect(formatRelativeDate('2026-12-18', NOW, 'dd/MM/yyyy')).toBe('Mañana');
    expect(formatRelativeDate('2026-12-16', NOW, 'dd/MM/yyyy')).toBe('Ayer');
    expect(formatRelativeDate('2026-12-21', NOW, 'dd/MM/yyyy')).toBe('lun 21/12/2026');
  });
});
