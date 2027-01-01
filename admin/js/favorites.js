// Favorites are a personal shortcut, kept in this browser until the API stores them.
import { readPref, writePref } from './dom.js';

const keyOf = (object, row) => `${object.id}/${row.id}`;
export const isFavorite = (object, row) => readPref('favorites', []).includes(keyOf(object, row));
export function toggleFavorite(object, row) {
  const key = keyOf(object, row);
  const saved = readPref('favorites', []);
  writePref('favorites', saved.includes(key) ? saved.filter((other) => other !== key) : [...saved, key]);
}
