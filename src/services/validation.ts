/** Error con mensajes por campo, para mostrarlos junto a cada control del formulario. */
export class ValidationError extends Error {
  readonly fieldErrors: Record<string, string>;

  constructor(fieldErrors: Record<string, string>) {
    super(Object.values(fieldErrors)[0] ?? 'Datos no válidos');
    this.name = 'ValidationError';
    this.fieldErrors = fieldErrors;
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} no existe o ya fue eliminado`);
    this.name = 'NotFoundError';
  }
}

export const LIMITS = {
  title: 200,
  description: 2000,
  notes: 5000,
  categoryName: 40,
} as const;
