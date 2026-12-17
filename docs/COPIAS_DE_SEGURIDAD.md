# Copias de seguridad

Los datos de Recordatorios solo existen en la base de datos local del navegador (IndexedDB) del
dispositivo. No hay servidor ni nube, así que **la copia de seguridad es la única forma de no perderlos**
si se borran los datos del navegador, se cambia de dispositivo o se desinstala la app.

Todo ocurre en el dispositivo. El archivo se genera en memoria y se descarga (o se comparte con la hoja
del sistema en iPhone/Android). La aplicación nunca lo envía a ningún servidor.

## Uso

**Configuración → Copias de seguridad**

- **Exportar**: descarga `recordatorios-copia-AAAA-MM-DD-HHMM.json`. En iPhone y Android aparece
  también **Compartir**, para guardarlo en Archivos, Drive, etc.
- **Importar**: elige un archivo `.json`. Antes de cambiar nada se muestra qué contiene y qué pasaría.
  - **Combinar** (predeterminado): añade lo que falta y conserva todo lo que ya hay. No borra nada.
  - **Reemplazar todo**: borra los datos del dispositivo y carga los de la copia, ajustes incluidos.
    Hay que escribir `REEMPLAZAR`, y por defecto se descarga antes una copia de los datos actuales.
- Tras importar, el aviso ofrece **Deshacer** durante unos segundos: restaura el estado previo.

La copia **no está cifrada**: guárdala en un lugar de confianza.

## Qué se valida al importar

El archivo se valida entero antes de tocar la base de datos. Si algo no es válido se rechaza, se
explica qué registro falla y por qué, y **no se importa nada**.

| Comprobación | Resultado si falla |
|---|---|
| Tamaño > 0 y ≤ 20 MB | Rechazado |
| JSON válido | Rechazado ("puede estar dañado o incompleto") |
| `app` = `"recordatorios"` | Rechazado ("no es una copia de Recordatorios") |
| `formatVersion` entero y ≤ versión actual | Rechazado (si es mayor, pide actualizar la app) |
| `counts` coincide con el número de registros | Rechazado (archivo truncado o editado) |
| Cada recordatorio cumple las mismas reglas que el formulario (título, límites, fecha real, hora, prioridad, estado, repetición con al menos una fecha…) | Rechazado, indicando el registro |
| Categorías: nombre, color, orden | Rechazado, indicando el registro |
| Identificadores únicos; nombres de categoría únicos | Rechazado |
| Recordatorio con una categoría que no está en el archivo | Se importa sin categoría (aviso) |
| Historial de un recordatorio que no está en el archivo, u ocurrencia repetida | Se ignora (aviso) |
| Ajuste desconocido o con valor no válido | Se ignora (aviso) |

Solo se copian los campos conocidos de cada registro; cualquier otro campo del archivo se descarta.
El índice interno de búsqueda (`searchTokens`) no se exporta: se reconstruye al importar.

## Detección de duplicados (modo Combinar)

| Caso | Qué se hace |
|---|---|
| Mismo identificador y mismo contenido | Duplicado: se omite |
| Mismo identificador, contenido distinto | Gana la versión modificada más tarde (`updatedAt`) |
| Otro identificador pero mismo título (sin distinguir mayúsculas ni tildes), fecha, hora y repetición | Duplicado: se omite |
| Categoría con otro identificador pero el mismo nombre | Se usa la del dispositivo; los recordatorios importados se asignan a ella |
| Ocurrencia completada que ya está en el historial | Se omite (índice único `[reminderId+occurrenceDate]`) |
| Ajustes | Se conservan los del dispositivo |

Las cinco categorías iniciales tienen identificadores fijos, así que coinciden entre dispositivos.

La escritura se hace en **una única transacción** de IndexedDB: si falla, no cambia nada. Al terminar se
recalcula el estado de cada serie a partir de su historial.

## Formato del archivo (versión 1)

```json
{
  "app": "recordatorios",
  "formatVersion": 1,
  "schemaVersion": 1,
  "appVersion": "0.1.0",
  "exportedAt": "2026-12-17T18:41:00.000Z",
  "counts": { "reminders": 2, "categories": 5, "completedOccurrences": 1, "settings": 1 },
  "data": {
    "reminders": [ { "id": "…", "title": "Dentista", "description": "", "date": "2026-12-20",
                     "time": "10:30", "categoryId": "cat-salud", "priority": "high", "status": "pending",
                     "repeat": { "frequency": "none", "interval": 1, "unit": "day", "weekdays": [],
                                 "endDate": null, "count": null },
                     "notes": "", "createdAt": "…", "updatedAt": "…", "completedAt": null } ],
    "categories": [ { "id": "cat-personal", "name": "Personal", "color": "indigo", "order": 0,
                      "createdAt": "…", "updatedAt": "…" } ],
    "completedOccurrences": [ { "id": "…", "reminderId": "…", "occurrenceDate": "2026-12-15",
                                "completedAt": "…" } ],
    "settings": [ { "key": "dateFormat", "value": "dd/MM/yyyy" } ]
  }
}
```

- `date` ('yyyy-MM-dd') y `time` ('HH:mm' o `null` = todo el día) son hora de reloj, sin zona horaria.
- `createdAt`, `updatedAt`, `completedAt` y `exportedAt` son instantes ISO 8601 en UTC.
- El tema (claro u oscuro) es una preferencia de cada dispositivo y no se incluye.

### Cambios futuros del formato

`formatVersion` es independiente de la versión de la app y del esquema de IndexedDB. Si el formato
cambia, se sube a 2 y `parseBackup` convierte los archivos de la versión 1 antes de validarlos, de modo
que las copias antiguas siguen pudiendo importarse. Un archivo de una versión más reciente que la app
se rechaza con un mensaje que pide actualizarla.

## Pruebas

- Unitarias: `src/services/backupService.test.ts` (`npm test`).
- En navegador real: `scripts/e2e-backup.mjs` (incluido en `npm run test:e2e`).
