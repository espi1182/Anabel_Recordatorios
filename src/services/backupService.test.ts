import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/database/db';
import { BACKUP_FORMAT_VERSION, type BackupFile, type ParsedBackup } from '@/types/backup';
import type { RepeatRule } from '@/types/reminder';
import {
  BackupError,
  MAX_BACKUP_BYTES,
  backupFileName,
  createBackup,
  importBackup,
  parseBackup,
  planHasChanges,
  planImport,
  readBackupFile,
  serializeBackup,
} from './backupService';
import { completeOccurrence, createReminder, getReminder, listOccurrenceHistory, searchReminders, updateReminder } from './reminderService';
import { createCategory } from './categoryService';
import { getSettings, setSetting } from './settingsService';

const DAILY: RepeatRule = { frequency: 'daily', interval: 1, unit: 'day', weekdays: [], endDate: null, count: null };

beforeEach(async () => {
  await db.delete();
  await db.open();
});

async function seed() {
  const cat = await createCategory({ name: 'Médico', color: 'red' });
  const dentist = await createReminder({
    title: 'Dentista',
    description: 'Revisión anual',
    date: '2026-12-20',
    time: '10:30',
    categoryId: cat.id,
    priority: 'high',
    notes: 'Llevar radiografías',
  });
  const pill = await createReminder({ title: 'Pastilla', date: '2026-12-01', time: '08:00', repeat: DAILY });
  await completeOccurrence(pill.id, '2026-12-01');
  await completeOccurrence(pill.id, '2026-12-02');
  await setSetting('dateFormat', 'yyyy-MM-dd');
  await setSetting('notifyLeadMinutes', 15);
  return { cat, dentist, pill };
}

async function exportText(): Promise<string> {
  return serializeBackup(await createBackup());
}

function mutate(text: string, fn: (file: BackupFile) => void): string {
  const file = JSON.parse(text) as BackupFile;
  fn(file);
  return JSON.stringify(file);
}

function problemsOf(fn: () => unknown): string {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(BackupError);
    const e = err as BackupError;
    return [e.message, ...e.problems].join('\n');
  }
  throw new Error('No se rechazó el archivo');
}

describe('exportar', () => {
  it('incluye todas las tablas, la versión del formato y los totales', async () => {
    await seed();
    const file = await createBackup(new Date('2026-12-17T10:00:00Z'));
    expect(file.app).toBe('recordatorios');
    expect(file.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(file.schemaVersion).toBe(1);
    expect(file.exportedAt).toBe('2026-12-17T10:00:00.000Z');
    expect(file.counts).toEqual({ reminders: 2, categories: 6, completedOccurrences: 2, settings: 2 });
    expect(file.data.reminders).toHaveLength(2);
    // El índice interno de búsqueda no se exporta.
    expect(file.data.reminders.every((r) => !('searchTokens' in r))).toBe(true);
  });

  it('genera un nombre de archivo con fecha y hora locales', () => {
    expect(backupFileName(new Date(2026, 0, 5, 9, 7))).toBe('recordatorios-copia-2026-01-05-0907.json');
  });
});

describe('validar archivo', () => {
  it('acepta una copia recién exportada sin avisos', async () => {
    await seed();
    const parsed = parseBackup(await exportText());
    expect(parsed.warnings).toEqual([]);
    expect(parsed.counts).toEqual({ reminders: 2, categories: 6, completedOccurrences: 2, settings: 2 });
  });

  it('rechaza archivos que no son JSON, de otra app o de un formato más reciente', async () => {
    expect(problemsOf(() => parseBackup('{ esto no es json'))).toMatch(/no es un JSON válido/);
    expect(problemsOf(() => parseBackup('[]'))).toMatch(/no es una copia de seguridad de Recordatorios/);
    expect(problemsOf(() => parseBackup(JSON.stringify({ app: 'otra', data: {} })))).toMatch(/no es una copia/);
    const text = await exportText();
    expect(problemsOf(() => parseBackup(mutate(text, (f) => (f.formatVersion = BACKUP_FORMAT_VERSION + 1))))).toMatch(
      /versión más reciente/,
    );
    expect(problemsOf(() => parseBackup(mutate(text, (f) => (f.formatVersion = 0))))).toMatch(/versión del formato/);
  });

  it('acepta el BOM de algunos editores', async () => {
    expect(() => parseBackup(`\uFEFF${'{"app":"recordatorios"}'}`)).toThrow(/versión del formato/);
  });

  it('detecta archivos truncados o modificados por los totales declarados', async () => {
    await seed();
    const text = mutate(await exportText(), (f) => f.data.reminders.pop());
    const msg = problemsOf(() => parseBackup(text));
    expect(msg).toMatch(/incompleto o se modificó/);
    expect(msg).toMatch(/indica 2 recordatorios, pero contiene 1/);
  });

  it('rechaza registros no válidos indicando cuál y por qué', async () => {
    await seed();
    const text = mutate(await exportText(), (f) => {
      const r = f.data.reminders.find((x) => x.title === 'Dentista')!;
      r.date = '2026-02-30';
      r.priority = 'altísima' as never;
    });
    const msg = problemsOf(() => parseBackup(text));
    expect(msg).toMatch(/no se ha importado nada/);
    expect(msg).toMatch(/Recordatorio n\.º \d \(«Dentista»\): La prioridad no es válida\./);
  });

  it('rechaza identificadores repetidos y categorías con el mismo nombre', async () => {
    await seed();
    const base = await exportText();
    const dupReminder = mutate(base, (f) => {
      f.data.reminders[1].id = f.data.reminders[0].id;
    });
    expect(problemsOf(() => parseBackup(dupReminder))).toMatch(/recordatorios repetidos/);
    const dupName = mutate(base, (f) => {
      f.data.categories[1].name = ' personal ';
    });
    expect(problemsOf(() => parseBackup(dupName))).toMatch(/varias categorías con el nombre «personal»/);
  });

  it('corrige referencias rotas con aviso en vez de rechazar el archivo', async () => {
    const { cat } = await seed();
    const text = mutate(await exportText(), (f) => {
      f.data.categories = f.data.categories.filter((c) => c.id !== cat.id);
      f.data.completedOccurrences.push({ id: 'x', reminderId: 'no-existe', occurrenceDate: '2026-12-03', completedAt: '2026-12-03T08:00:00.000Z' });
      f.data.settings.push({ key: 'desconocido' as never, value: 1 as never });
      f.counts = { reminders: 2, categories: 5, completedOccurrences: 3, settings: 3 };
    });
    const parsed = parseBackup(text);
    expect(parsed.data.reminders.find((r) => r.title === 'Dentista')!.categoryId).toBeNull();
    expect(parsed.data.completedOccurrences).toHaveLength(2);
    expect(parsed.data.settings).toHaveLength(2);
    expect(parsed.warnings).toHaveLength(3);
  });

  it('rechaza archivos vacíos o demasiado grandes sin leerlos', async () => {
    await expect(readBackupFile(new Blob([]))).rejects.toThrow(/vacío/);
    const huge = { size: MAX_BACKUP_BYTES + 1, text: () => Promise.reject(new Error('no debería leerse')) } as unknown as Blob;
    await expect(readBackupFile(huge)).rejects.toThrow(/demasiado grande/);
  });
});

describe('importar: reemplazar', () => {
  it('restaura exactamente los datos exportados (ida y vuelta)', async () => {
    const { pill } = await seed();
    const text = await exportText();
    const before = await createBackup(new Date(0));

    await db.delete();
    await db.open();
    await createReminder({ title: 'Se borrará', date: '2026-12-25' });

    const plan = await importBackup(parseBackup(text), 'replace');
    expect(plan.current.reminders).toBe(1);
    expect(plan.reminders.added).toBe(2);

    const after = await createBackup(new Date(0));
    const sortById = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
    expect(sortById(after.data.reminders)).toEqual(sortById(before.data.reminders));
    expect(sortById(after.data.categories)).toEqual(sortById(before.data.categories));
    expect(sortById(after.data.completedOccurrences)).toEqual(sortById(before.data.completedOccurrences));
    expect((await getSettings()).dateFormat).toBe('yyyy-MM-dd');
    expect((await getSettings()).notifyLeadMinutes).toBe(15);
    // El índice de búsqueda se reconstruye.
    expect((await searchReminders('radiograf')).length + (await searchReminders('revision')).length).toBe(1);
    expect((await listOccurrenceHistory(pill.id)).map((o) => o.occurrenceDate)).toEqual(['2026-12-02', '2026-12-01']);
  });

  it('si algo falla al escribir no cambia nada (transacción)', async () => {
    await seed();
    const parsed = parseBackup(await exportText());
    const broken: ParsedBackup = {
      ...parsed,
      // Saltándose la validación: dos recordatorios con el mismo id hacen fallar bulkAdd.
      data: { ...parsed.data, reminders: [parsed.data.reminders[0], parsed.data.reminders[0]] },
    };
    await createReminder({ title: 'Debe sobrevivir', date: '2026-12-25' });
    await expect(importBackup(broken, 'replace')).rejects.toThrow();
    expect(await db.reminders.count()).toBe(3);
    expect(await db.completedOccurrences.count()).toBe(2);
    expect(await db.categories.count()).toBe(6);
  });
});

describe('importar: combinar', () => {
  it('importar la misma copia dos veces no duplica nada', async () => {
    await seed();
    const parsed = parseBackup(await exportText());
    const plan = await planImport(parsed, 'merge');
    expect(plan.reminders).toEqual({ added: 0, updated: 0, duplicates: 2, keptLocal: 0 });
    expect(plan.categories.duplicates).toBe(6);
    expect(plan.completedOccurrences.duplicates).toBe(2);
    expect(planHasChanges(plan)).toBe(false);
    await importBackup(parsed, 'merge');
    expect(await db.reminders.count()).toBe(2);
    expect(await db.completedOccurrences.count()).toBe(2);
  });

  it('añade lo nuevo y conserva los datos y ajustes del dispositivo', async () => {
    await seed();
    const text = await exportText();
    await db.delete();
    await db.open();
    const mine = await createReminder({ title: 'Mío', date: '2026-12-24' });
    await setSetting('timeFormat', '12h');

    const plan = await importBackup(parseBackup(text), 'merge');
    expect(plan.reminders.added).toBe(2);
    expect(plan.categories).toMatchObject({ added: 1, duplicates: 5 }); // las 5 iniciales tienen id fijo
    expect(plan.completedOccurrences.added).toBe(2);
    expect(plan.settings).toBe(0);
    expect(await getReminder(mine.id)).toBeDefined();
    expect(await db.reminders.count()).toBe(3);
    const s = await getSettings();
    expect(s.timeFormat).toBe('12h');
    expect(s.dateFormat).toBe('dd/MM/yyyy');
  });

  it('detecta duplicados por contenido aunque tengan otro identificador', async () => {
    await seed();
    const text = await exportText();
    await db.delete();
    await db.open();
    // Creados a mano en otro dispositivo: otros ids, mismo contenido.
    const cat = await createCategory({ name: 'medico', color: 'teal' });
    const pill = await createReminder({ title: 'pastilla ', date: '2026-12-01', time: '08:00', repeat: DAILY });
    await completeOccurrence(pill.id, '2026-12-01');

    const plan = await importBackup(parseBackup(text), 'merge');
    expect(plan.categories).toMatchObject({ added: 0, duplicates: 6 });
    expect(plan.reminders).toMatchObject({ added: 1, duplicates: 1 });
    // El historial se une sobre el recordatorio local, sin repetir el día 1.
    expect(plan.completedOccurrences).toMatchObject({ added: 1, duplicates: 1 });
    expect((await listOccurrenceHistory(pill.id)).map((o) => o.occurrenceDate)).toEqual(['2026-12-02', '2026-12-01']);
    // El dentista importado queda en la categoría local con el mismo nombre.
    const dentist = (await db.reminders.toArray()).find((r) => r.title === 'Dentista')!;
    expect(dentist.categoryId).toBe(cat.id);
  });

  it('con el mismo identificador gana la versión modificada más tarde', async () => {
    const { dentist } = await seed();
    const text = await exportText(); // contiene "Dentista" sin cambios

    // Cambio local posterior a la copia: se conserva.
    await updateReminder(dentist.id, { title: 'Dentista (cambiado aquí)' });
    let plan = await importBackup(parseBackup(text), 'merge');
    expect(plan.reminders.keptLocal).toBe(1);
    expect((await getReminder(dentist.id))!.title).toBe('Dentista (cambiado aquí)');

    // Copia con un cambio aún más reciente: se aplica.
    const newer = mutate(text, (f) => {
      const r = f.data.reminders.find((x) => x.id === dentist.id)!;
      r.title = 'Dentista (desde la copia)';
      r.updatedAt = new Date(Date.now() + 60_000).toISOString();
    });
    plan = await importBackup(parseBackup(newer), 'merge');
    expect(plan.reminders.updated).toBe(1);
    const updated = (await getReminder(dentist.id))!;
    expect(updated.title).toBe('Dentista (desde la copia)');
    expect(await searchReminders('desde copia')).toHaveLength(1);
  });

  it('una serie importada con todas sus ocurrencias completadas queda como completada', async () => {
    const r = await createReminder({
      title: 'Tres veces',
      date: '2026-12-01',
      repeat: { ...DAILY, count: 3 },
    });
    await completeOccurrence(r.id, '2026-12-01');
    await completeOccurrence(r.id, '2026-12-02');
    const text = mutate(await exportText(), (f) => {
      f.data.completedOccurrences.push({ id: 'c3', reminderId: r.id, occurrenceDate: '2026-12-03', completedAt: '2026-12-03T09:00:00.000Z' });
      f.counts.completedOccurrences++;
    });
    await importBackup(parseBackup(text), 'merge');
    const after = (await getReminder(r.id))!;
    expect(after.status).toBe('completed');
    // Fecha de completado de la serie = la última del historial.
    const history = await listOccurrenceHistory(r.id);
    expect(history).toHaveLength(3);
    expect(after.completedAt).toBe(history.map((o) => o.completedAt).sort().at(-1));
  });
});
