export type CategoryColor =
  | 'slate'
  | 'red'
  | 'orange'
  | 'amber'
  | 'emerald'
  | 'teal'
  | 'sky'
  | 'indigo'
  | 'violet'
  | 'pink';

export interface Category {
  id: string;
  name: string;
  color: CategoryColor;
  /** Posición en las listas. */
  order: number;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORY_COLORS: readonly CategoryColor[] = [
  'slate',
  'red',
  'orange',
  'amber',
  'emerald',
  'teal',
  'sky',
  'indigo',
  'violet',
  'pink',
];
