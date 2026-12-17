import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/database/db';
import { DEFAULT_REPEAT, type RepeatRule } from '@/types/reminder';
import {
  completeOccurrence,
  listOccurrenceHistory,
  uncompleteOccurrence,
  createReminder,
  deleteReminder,
  getReminder,
  listReminders,
  listRemindersBetween,
  listRemindersByStatus,
  matchesQuery,
  postponeReminder,
  restoreReminder,
  restoreReminderState,
  searchReminders,
  setReminderCompleted,
  updateReminder,
  validateReminderInput,
} from './reminderService';
import { createCategory, deleteCategory, updateCategory } from './categoryService';
import { getSettings, setSetting } from './settingsService';
import { clearAllData } from './storageService';
import { ValidationError } from './validation';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('base de datos', () => {
  it('crea las categorías iniciales en la primera apertura', async () => {
    const cats = await db.categories.orderBy('order').toArray();
    expect(cats.map((c) => c.name)).toEqual(['Personal', 'Trabajo', 'Salud', 'Hogar', 'Finanzas']);
  });

  it('impide duplicar una ocurrencia completada (índice compuesto único)', async () => {
    const r = await createReminder({ title: 'Pastilla', date: '2026-12-17' });
    const occ = { reminderId: r.id, occurrenceDate: '2026-12-17', completedAt: new Date().toISOString() };
    await db.completedOccurrences.add({ id: 'a', ...occ });
    await expect(db.completedOccurrences.add({ id: 'b', ...occ })).rejects.toThrow();
  });
});

describe('recordatorios: crear y leer', () => {
  it('crea con valores por defecto y lo recupera', async () => {
    const r = await createReminder({ title: '  Llamar al médico  ', date: '2026-12-20', time: '09:30' });
    expect(r.title).toBe('Llamar al médico');
    expect(r.status).toBe('pending');
    expect(r.priority).toBe('medium');
    expect(r.repeat.frequency).toBe('none');
    expect(r.createdAt).toBe(r.updatedAt);
    expect(r).not.toHaveProperty('searchTokens');
    expect(await getReminder(r.id)).toEqual(r);
  });

  it('rechaza datos no válidos', async () => {
    await expect(createReminder({ title: '   ', date: '2026-12-20' })).rejects.toBeInstanceOf(ValidationError);
    expect(validateReminderInput({ title: 'x', date: '2026-02-30' }).date).toBeDefined();
    expect(validateReminderInput({ title: 'x', date: '2026-12-01', time: '25:00' }).time).toBeDefined();
    expect(validateReminderInput({ title: 'x'.repeat(201), date: '2026-12-01' }).title).toBeDefined();
    expect(await listReminders()).toHaveLength(0);
  });

  it('descarta una categoría inexistente', async () => {
    const r = await createReminder({ title: 'x', date: '2026-12-20', categoryId: 'no-existe' });
    expect(r.categoryId).toBeNull();
  });

  it('lista por rango de fechas y por estado usando índices', async () => {
    await createReminder({ title: 'a', date: '2026-12-01' });
    const b = await createReminder({ title: 'b', date: '2026-12-15' });
    await createReminder({ title: 'c', date: '2027-01-02' });
    expect((await listRemindersBetween('2026-12-01', '2026-12-31')).map((r) => r.title).sort()).toEqual(['a', 'b']);
    await setReminderCompleted(b.id, true);
    expect((await listRemindersByStatus('completed')).map((r) => r.id)).toEqual([b.id]);
  });
});

describe('recordatorios: búsqueda', () => {
  it('busca por título y descripción sin tildes ni mayúsculas, por prefijo de palabra', async () => {
    await createReminder({ title: 'Cumpleaños de Ana', date: '2026-12-20' });
    await createReminder({ title: 'Pagar luz', description: 'Factura del MES', date: '2026-12-21' });
    await createReminder({ title: 'Dentista', date: '2026-12-22' });

    expect((await searchReminders('cumple')).map((r) => r.title)).toEqual(['Cumpleaños de Ana']);
    expect((await searchReminders('CUMPLEANOS ana')).map((r) => r.title)).toEqual(['Cumpleaños de Ana']);
    expect((await searchReminders('factura mes')).map((r) => r.title)).toEqual(['Pagar luz']);
    expect(await searchReminders('inexistente')).toHaveLength(0);
    expect(await searchReminders('  ')).toHaveLength(3);
    expect(matchesQuery({ title: 'Médico', description: '' }, 'medi')).toBe(true);
  });

  it('actualiza el índice de búsqueda al editar', async () => {
    const r = await createReminder({ title: 'Comprar pan', date: '2026-12-20' });
    await updateReminder(r.id, { title: 'Comprar leche' });
    expect(await searchReminders('pan')).toHaveLength(0);
    expect(await searchReminders('leche')).toHaveLength(1);
  });
});

describe('recordatorios: actualizar, completar, posponer', () => {
  it('edita campos y actualiza la fecha de modificación', async () => {
    const r = await createReminder({ title: 'a', date: '2026-12-20', time: '10:00' });
    await new Promise((res) => setTimeout(res, 5));
    const u = await updateReminder(r.id, { priority: 'urgent', time: null, notes: 'nota' });
    expect(u.priority).toBe('urgent');
    expect(u.time).toBeNull();
    expect(u.notes).toBe('nota');
    expect(u.title).toBe('a');
    expect(u.createdAt).toBe(r.createdAt);
    expect(u.updatedAt > r.updatedAt).toBe(true);
  });

  it('completa y reabre', async () => {
    const r = await createReminder({ title: 'a', date: '2026-12-20' });
    const c = await setReminderCompleted(r.id, true);
    expect(c.status).toBe('completed');
    expect(c.completedAt).not.toBeNull();
    const p = await setReminderCompleted(r.id, false);
    expect(p.status).toBe('pending');
    expect(p.completedAt).toBeNull();
  });

  it('pospone cambiando fecha, hora y estado', async () => {
    const r = await createReminder({ title: 'a', date: '2026-12-20', time: '10:00' });
    const p = await postponeReminder(r.id, '2026-12-21', '11:00');
    expect(p).toMatchObject({ date: '2026-12-21', time: '11:00', status: 'postponed' });
    await expect(postponeReminder(r.id, 'mal', null)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('recordatorios: deshacer completar/posponer', () => {
  it('restaura exactamente el estado previo', async () => {
    const r = await createReminder({ title: 'a', date: '2026-12-20', time: '10:00' });
    const postponed = await postponeReminder(r.id, '2026-12-21', '10:00');
    const prev = { date: postponed.date, time: postponed.time, status: postponed.status, completedAt: postponed.completedAt };
    await setReminderCompleted(r.id, true);
    const restored = await restoreReminderState(r.id, prev);
    expect(restored).toMatchObject({ date: '2026-12-21', status: 'postponed', completedAt: null });
  });
});

describe('recordatorios: eliminar y deshacer', () => {
  it('elimina con su historial y lo restaura', async () => {
    const r = await createReminder({ title: 'a', date: '2026-12-20' });
    await db.completedOccurrences.add({ id: 'o1', reminderId: r.id, occurrenceDate: '2026-12-20', completedAt: 'x' });

    const snap = await deleteReminder(r.id);
    expect(await getReminder(r.id)).toBeUndefined();
    expect(await db.completedOccurrences.count()).toBe(0);

    await restoreReminder(snap);
    expect(await getReminder(r.id)).toEqual(r);
    expect(await db.completedOccurrences.count()).toBe(1);
  });
});

describe('recordatorios que se repiten', () => {
  // Serie futura para que el resultado no dependa del día en que se ejecuta la prueba.
  const weekly: RepeatRule = { frequency: 'weekly', interval: 1, unit: 'week', weekdays: [1, 3], endDate: null, count: 3 };

  it('normaliza la regla y valida que tenga alguna fecha', async () => {
    const r = await createReminder({
      title: 'Gimnasio',
      date: '2030-01-07', // lunes
      repeat: { ...weekly, weekdays: [3, 1, 1], interval: 7 },
    });
    expect(r.repeat).toEqual({ ...weekly, weekdays: [1, 3] });

    const daily = await createReminder({
      title: 'Agua',
      date: '2030-01-07',
      repeat: { ...weekly, frequency: 'daily', weekdays: [5] },
    });
    expect(daily.repeat).toMatchObject({ frequency: 'daily', unit: 'day', weekdays: [] });

    // Miércoles de inicio, solo lunes, y termina el martes siguiente: ninguna fecha.
    const errors = validateReminderInput({
      title: 'x',
      date: '2030-01-09',
      repeat: { ...weekly, weekdays: [1], count: null, endDate: '2030-01-13' },
    });
    expect(errors.repeat).toMatch(/ninguna fecha/);
  });

  it('completa ocurrencias sin duplicarlas y termina la serie con la última', async () => {
    const r = await createReminder({ title: 'Gimnasio', date: '2030-01-07', repeat: weekly });
    // Ocurrencias: lun 7, mié 9 y lun 14.
    await completeOccurrence(r.id, '2030-01-09');
    await completeOccurrence(r.id, '2030-01-09'); // segunda vez: no duplica
    expect(await db.completedOccurrences.count()).toBe(1);
    expect((await getReminder(r.id))?.status).toBe('pending');

    await expect(completeOccurrence(r.id, '2030-01-08')).rejects.toBeInstanceOf(ValidationError);
    await expect(completeOccurrence(r.id, '2030-01-21')).rejects.toBeInstanceOf(ValidationError); // pasada la 3.ª

    await completeOccurrence(r.id, '2030-01-07');
    await completeOccurrence(r.id, '2030-01-14', '2030-01-14T10:00:00.000Z');
    const finished = await getReminder(r.id);
    expect(finished).toMatchObject({ status: 'completed', completedAt: '2030-01-14T10:00:00.000Z' });

    const history = await listOccurrenceHistory(r.id);
    expect(history.map((h) => h.occurrenceDate)).toEqual(['2030-01-14', '2030-01-09', '2030-01-07']);

    await uncompleteOccurrence(r.id, '2030-01-14');
    expect(await getReminder(r.id)).toMatchObject({ status: 'pending', completedAt: null });
    expect(await db.completedOccurrences.count()).toBe(2);
  });

  it('no se completa ni pospone la serie entera', async () => {
    const r = await createReminder({ title: 'Agua', date: '2030-01-07', repeat: weekly });
    await expect(setReminderCompleted(r.id, true)).rejects.toBeInstanceOf(ValidationError);
    await expect(postponeReminder(r.id, '2030-01-08', null)).rejects.toBeInstanceOf(ValidationError);
  });

  it('al dejar de repetirse vuelve a pendiente y conserva el historial', async () => {
    const r = await createReminder({ title: 'Agua', date: '2030-01-07', repeat: { ...weekly, count: 1 } });
    await completeOccurrence(r.id, '2030-01-07');
    expect((await getReminder(r.id))?.status).toBe('completed');

    const updated = await updateReminder(r.id, { repeat: DEFAULT_REPEAT });
    expect(updated).toMatchObject({ status: 'pending', completedAt: null });
    expect(await db.completedOccurrences.count()).toBe(1);
  });

  it('al ampliar una serie terminada vuelve a estar pendiente', async () => {
    const r = await createReminder({ title: 'Agua', date: '2030-01-07', repeat: { ...weekly, count: 1 } });
    await completeOccurrence(r.id, '2030-01-07');
    const updated = await updateReminder(r.id, { repeat: { ...weekly, count: 5 } });
    expect(updated.status).toBe('pending');
  });
});

describe('categorías', () => {
  it('crea, impide nombres duplicados y edita', async () => {
    const c = await createCategory({ name: 'Viajes', color: 'teal' });
    expect(c.order).toBe(5);
    await expect(createCategory({ name: 'viajes', color: 'red' })).rejects.toBeInstanceOf(ValidationError);
    await expect(createCategory({ name: 'PERSONAL', color: 'red' })).rejects.toBeInstanceOf(ValidationError);
    const u = await updateCategory(c.id, { name: 'Vacaciones', color: 'pink' });
    expect(u).toMatchObject({ name: 'Vacaciones', color: 'pink' });
  });

  it('al borrar una categoría, sus recordatorios quedan sin categoría', async () => {
    const c = await createCategory({ name: 'Temporal', color: 'red' });
    const r = await createReminder({ title: 'a', date: '2026-12-20', categoryId: c.id });
    expect(r.categoryId).toBe(c.id);
    await deleteCategory(c.id);
    expect((await getReminder(r.id))?.categoryId).toBeNull();
    expect(await db.categories.get(c.id)).toBeUndefined();
  });
});

describe('ajustes y borrado total', () => {
  it('guarda ajustes válidos y rechaza los no válidos', async () => {
    expect(await getSettings()).toEqual({
      dateFormat: 'dd/MM/yyyy',
      timeFormat: '24h',
      notificationsEnabled: false,
      notifyLeadMinutes: 0,
      allDayAlertTime: '09:00',
    });
    await setSetting('timeFormat', '12h');
    await setSetting('notificationsEnabled', true);
    await setSetting('notifyLeadMinutes', 15);
    await setSetting('allDayAlertTime', '08:30');
    expect(await getSettings()).toMatchObject({
      timeFormat: '12h',
      notificationsEnabled: true,
      notifyLeadMinutes: 15,
      allDayAlertTime: '08:30',
    });
    // @ts-expect-error valor no permitido a propósito
    await expect(setSetting('timeFormat', 'xx')).rejects.toThrow();
    // @ts-expect-error antelación no ofrecida
    await expect(setSetting('notifyLeadMinutes', 7)).rejects.toThrow();
    await expect(setSetting('allDayAlertTime', '25:00')).rejects.toThrow();
  });

  it('borra todo y restaura las categorías iniciales', async () => {
    await createReminder({ title: 'a', date: '2026-12-20' });
    await createCategory({ name: 'Extra', color: 'red' });
    await setSetting('timeFormat', '12h');
    await clearAllData();
    expect(await db.reminders.count()).toBe(0);
    expect(await db.settings.count()).toBe(0);
    expect(await db.categories.count()).toBe(5);
  });
});
