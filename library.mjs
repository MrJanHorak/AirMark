import { parseBackup, sample } from './model.mjs';
export const MAX_PIECES = 100;
export const MAX_FILE_BYTES = 16_000_000;
export const LIBRARY_TAG = 'airmark-library';
export const oldKey = 'airmark.working-piece.v1';
export const libraryKey = 'airmark.library.v1';
export function initialLibrary(piece = sample, id = 'first-piece') {
  return { kind: LIBRARY_TAG, version: 1, activeId: id, pieces: [{ id, piece }] };
}
export function parseLibrary(value) {
  if (!value || value.kind !== LIBRARY_TAG || value.version !== 1 ||
      !Array.isArray(value.pieces) || !value.pieces.length || value.pieces.length > MAX_PIECES)
    throw new Error('Invalid AirMark library');
  const ids = new Set();
  const pieces = value.pieces.map(entry => {
    if (!entry || typeof entry.id !== 'string' || !/^[a-z0-9-]{1,60}$/i.test(entry.id) || ids.has(entry.id))
      throw new Error('Invalid piece ID');
    ids.add(entry.id);
    return { id: entry.id, piece: parseBackup(entry.piece) };
  });
  if (!ids.has(value.activeId)) throw new Error('Unrecognized open piece');
  return { kind: LIBRARY_TAG, version: 1, activeId: value.activeId, pieces };
}
export function replaceActive(library, piece) {
  return { ...library, pieces: library.pieces.map(entry =>
    entry.id === library.activeId ? { ...entry, piece } : entry) };
}
export function addPiece(library, id, piece) {
  if (library.pieces.length >= MAX_PIECES || library.pieces.some(entry => entry.id === id))
    throw new Error('Could not add that piece');
  return { ...library, activeId: id, pieces: [...library.pieces, { id, piece }] };
}
export function openPiece(library, id) {
  return library.pieces.some(entry => entry.id === id) ? { ...library, activeId: id } : library;
}
export function activePiece(library) {
  return library.pieces.find(entry => entry.id === library.activeId).piece;
}
export function readLibrary(storage) {
  const saved = storage.getItem(libraryKey);
  if (saved !== null) return { library: parseLibrary(JSON.parse(saved)), migrated: false };
  const old = storage.getItem(oldKey);
  return { library: initialLibrary(old === null ? sample : parseBackup(JSON.parse(old))), migrated: old !== null };
}
export function removePiece(library, id) {
  const index = library.pieces.findIndex(entry => entry.id === id);
  if (index === -1) return library;
  const pieces = library.pieces.filter(entry => entry.id !== id);
  // An empty notebook is not a valid library; start again from a blank page.
  if (!pieces.length) return initialLibrary({ version: 1, title: '', text: 'Write here.', marks: [] }, id === 'first-piece' ? 'blank-piece' : 'first-piece');
  const activeId = library.activeId === id ? pieces[Math.min(index, pieces.length - 1)].id : library.activeId;
  return { ...library, activeId, pieces };
}
export function movePiece(library, id, delta) {
  const from = library.pieces.findIndex(entry => entry.id === id);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= library.pieces.length) return library;
  const pieces = [...library.pieces];
  const [entry] = pieces.splice(from, 1);
  pieces.splice(to, 0, entry);
  return { ...library, pieces };
}
