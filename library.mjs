import { MAX_LIMIT, MIN_LIMIT, parseBackup, plannedSeconds, sample } from './model.mjs';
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
  const out = { kind: LIBRARY_TAG, version: 1, activeId: value.activeId, pieces };
  if (value.sets !== undefined) out.sets = parseSets(value.sets, ids);
  return out;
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
  const out = { ...library, activeId, pieces };
  if (library.sets) out.sets = library.sets.map(set => ({ ...set, pieceIds: set.pieceIds.filter(other => other !== id) }));
  return out;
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

// Backup reminders. Browsers can clear site data (Safari after weeks without a visit), so
// after a week of unexported edits the page suggests exporting. Times are ms since epoch.
export const backupKey = 'airmark.backup.v1';
export const BACKUP_GRACE_DAYS = 7;
const DAY = 86_400_000;
export function readBackupState(raw) {
  try {
    const value = JSON.parse(raw ?? 'null');
    const time = n => Number.isFinite(n) && n > 0 ? n : null;
    return { firstChange: time(value?.firstChange), lastChange: time(value?.lastChange), lastExport: time(value?.lastExport) };
  } catch { return { firstChange: null, lastChange: null, lastExport: null }; }
}
export function noteChange(state, now) {
  return { ...state, firstChange: state.firstChange ?? now, lastChange: now };
}
export function noteExport(state, now) {
  return { firstChange: null, lastChange: null, lastExport: now };
}
// Whole days since the pieces were last safe, or null when no reminder is due.
export function backupDue(state, now) {
  if (!state.lastChange || (state.lastExport && state.lastExport >= state.lastChange)) return null;
  const since = state.lastExport ?? state.firstChange ?? state.lastChange;
  const days = Math.floor((now - since) / DAY);
  return days >= BACKUP_GRACE_DAYS ? days : null;
}

// Setlists: named, ordered runs of pieces, rehearsed back to back.
export const MAX_SETS = 50, MAX_SET_PIECES = 30, MAX_SET_NAME = 60;
function parseSets(list, pieceIds) {
  if (!Array.isArray(list) || list.length > MAX_SETS) throw new Error('Invalid sets');
  const ids = new Set();
  return list.map(set => {
    if (!set || typeof set.id !== 'string' || !/^[a-z0-9-]{1,60}$/i.test(set.id) || ids.has(set.id) || pieceIds.has(set.id))
      throw new Error('Invalid set ID');
    ids.add(set.id);
    const name = typeof set.name === 'string' ? set.name.trim() : '';
    if (!name || name.length > MAX_SET_NAME) throw new Error('Invalid set name');
    if (!Array.isArray(set.pieceIds) || set.pieceIds.length > MAX_SET_PIECES ||
        new Set(set.pieceIds).size !== set.pieceIds.length || !set.pieceIds.every(id => pieceIds.has(id)))
      throw new Error('Invalid set pieces');
    if (set.limit !== undefined && (!Number.isInteger(set.limit) || set.limit < MIN_LIMIT || set.limit > MAX_LIMIT))
      throw new Error('Invalid set limit');
    return { id: set.id, name, pieceIds: [...set.pieceIds], ...(set.limit ? { limit: set.limit } : {}) };
  });
}
export function saveSet(library, id, rawName, pieceIds, limit = null) {
  const name = rawName.trim().slice(0, MAX_SET_NAME);
  const known = new Set(library.pieces.map(entry => entry.id));
  const list = [...new Set(pieceIds)].filter(other => known.has(other)).slice(0, MAX_SET_PIECES);
  if (!name) throw new Error('A set needs a name');
  const sets = library.sets ?? [];
  const set = { id, name, pieceIds: list, ...(limit ? { limit } : {}) };
  if (sets.some(other => other.id === id)) return { ...library, sets: sets.map(other => other.id === id ? set : other) };
  if (sets.length >= MAX_SETS || known.has(id)) throw new Error('Could not add that set');
  return { ...library, sets: [...sets, set] };
}
export function removeSet(library, id) {
  if (!library.sets?.some(set => set.id === id)) return library;
  return { ...library, sets: library.sets.filter(set => set.id !== id) };
}
// One continuous piece for rehearsal: every piece's words in order, a blank line between,
// marks shifted to match, and each piece's title keyed by its first line.
export function composeSet(library, setId) {
  const set = library.sets?.find(other => other.id === setId);
  if (!set) return null;
  const parts = set.pieceIds.map(id => library.pieces.find(entry => entry.id === id).piece);
  const lines = [], marks = [], headings = new Map();
  for (const piece of parts) {
    if (lines.length) lines.push('');
    headings.set(lines.length, piece.title || 'Untitled piece');
    const offset = lines.length;
    lines.push(...piece.text.split('\n'));
    for (const mark of piece.marks) marks.push({ ...mark, line: mark.line + offset });
  }
  return { piece: { version: 1, title: set.name, text: lines.join('\n'), marks }, headings, pieces: parts };
}
export function setSeconds(library, setId, wpm) {
  const set = library.sets?.find(other => other.id === setId);
  if (!set) return 0;
  return set.pieceIds.reduce((total, id) => total + plannedSeconds(library.pieces.find(entry => entry.id === id).piece, wpm), 0);
}

// Bring in a shared set: each piece is added as a new copy and the set points at the copies.
export function addSharedSet(library, makeId, setId, shared) {
  if (library.pieces.length + shared.pieces.length > MAX_PIECES) throw new Error('Too many pieces');
  let next = library;
  const ids = [];
  for (const piece of shared.pieces) {
    const id = makeId();
    next = { ...next, pieces: [...next.pieces, { id, piece }] };
    ids.push(id);
  }
  next = { ...next, activeId: ids[0] ?? next.activeId };
  return saveSet(next, setId, shared.name, ids, shared.limit ?? null);
}
