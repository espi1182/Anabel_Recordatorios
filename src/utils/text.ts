/** Minúsculas y sin tildes, para comparar y buscar ("Médico" ≈ "medico"). */
export function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Palabras únicas normalizadas de un texto. */
export function tokenize(value: string): string[] {
  return [...new Set(normalizeText(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean))];
}
