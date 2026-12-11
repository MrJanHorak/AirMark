export const LIMIT = 18_000;
export const MAX_LINES = 300;
export const MAX_NOTE = 80;
// Glyphs follow common reading-aloud and music notation: a breath mark, then one or
// two slashes for a short or long pause. Stress is drawn as an underline, not a glyph.
export const CUES = {
  breath: { label: 'Breath', glyph: 'ʼ', hint: 'a breath, type unspecified' },
  inhale: { label: 'Inhale', glyph: 'in', hint: 'take air' },
  exhale: { label: 'Exhale', glyph: 'out', hint: 'release air' },
  sigh: { label: 'Sigh', glyph: 'sigh', hint: 'let the release be heard' },
  beat: { label: 'Short pause', glyph: '/', hint: 'a beat' },
  hold: { label: 'Long pause', glyph: '//', hint: 'a longer silence, not a held breath' },
  stress: { label: 'Stress', glyph: '', hint: 'give a word weight' }
};
export const BREATH_KINDS = ['breath', 'inhale', 'exhale', 'sigh'];
export const tokens = line => line.match(/\s+|\S+/gu) ?? [];
export const hasWord = token => typeof token === 'string' && /\S/u.test(token);
export const keyFor = (line, word, kind) => `${line}:${word}:${kind}`;
export const sample = {
  version: 1, title: 'The porch light',
  text: 'I kept the porch light on\nlong after I stopped waiting.\n\nIn the morning,\nI turned it off.',
  marks: [
    { line: 0, word: 5, kind: 'breath' },
    { line: 1, word: 4, kind: 'stress' },
    { line: 1, word: 4, kind: 'hold' },
    { line: 3, word: 2, kind: 'beat' }
  ]
};
export function validText(value) {
  return typeof value === 'string' && value.length <= LIMIT &&
    value.split('\n').length <= MAX_LINES && /\S/u.test(value) && !value.includes('\r');
}
export function parseBackup(value) {
  if (!value || value.version !== 1 || typeof value.title !== 'string' ||
      value.title.length > 100 || !validText(value.text) || !Array.isArray(value.marks) ||
      value.marks.length > LIMIT) throw new Error('Invalid AirMark backup');
  const counts = value.text.split('\n').map(l => tokens(l).filter(hasWord).length);
  const known = new Set();
  const breathGaps = new Set();
  const marks = value.marks.map(m => {
    if (!m || typeof m.kind !== 'string' || !Object.hasOwn(CUES, m.kind) || !Number.isInteger(m.line) ||
        !Number.isInteger(m.word) || m.line < 0 || m.line >= counts.length ||
        m.word < 0 || m.word >= counts[m.line]) throw new Error('Invalid cue');
    const key = keyFor(m.line, m.word, m.kind);
    if (known.has(key)) throw new Error('Duplicate cue');
    known.add(key);
    const gap = m.line + ':' + m.word;
    if (BREATH_KINDS.includes(m.kind)) {
      if (breathGaps.has(gap)) throw new Error('More than one breath cue at a word');
      breathGaps.add(gap);
    }
    if (m.note !== undefined && (typeof m.note !== 'string' || m.note.length > MAX_NOTE || /[\r\n]/u.test(m.note))) {
      throw new Error('Invalid cue note');
    }
    const note = m.note?.trim();
    return { line: m.line, word: m.word, kind: m.kind, ...(note ? { note } : {}) };
  });
  return { version: 1, title: value.title, text: value.text, marks };
}
export function toggleCue(piece, line, word, kind) {
  const atWord = m => m.line === line && m.word === word;
  const exact = m => atWord(m) && m.kind === kind;
  if (piece.marks.some(exact)) return { ...piece, marks: piece.marks.filter(m => !exact(m)) };
  const sibling = BREATH_KINDS.includes(kind)
    ? piece.marks.find(m => atWord(m) && BREATH_KINDS.includes(m.kind)) : undefined;
  const mark = { line, word, kind, ...(sibling?.note ? { note: sibling.note } : {}) };
  return { ...piece, marks: [...piece.marks.filter(m => m !== sibling), mark] };
}
export function setCueNote(piece, line, word, kind, input) {
  const note = input.replace(/[\r\n]/g, ' ').trim().slice(0, MAX_NOTE);
  return { ...piece, marks: piece.marks.map(m => {
    if (m.line !== line || m.word !== word || m.kind !== kind) return m;
    return { line, word, kind, ...(note ? { note } : {}) };
  }) };
}
const words = line => tokens(line).filter(hasWord);
const plain = word => word.toLocaleLowerCase().replace(/[^\p{L}\p{N}']+/gu, '');
// Longest common subsequence of two lists, as matched index pairs.
function commonPairs(a, b, same) {
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] = same(a[i], b[j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(a[i], b[j])) { pairs.push([i, j]); i++; j++; }
    else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}
// Word positions that survive a small edit, or null when too much of the line changed
// to trust any match (an isolated common word never carries a cue on its own).
export function alignWords(before, after) {
  const a = words(before).map(plain);
  const b = words(after).map(plain);
  const pairs = commonPairs(a, b, (x, y) => x !== '' && x === y);
  const longest = Math.max(a.length, b.length);
  if (pairs.length * 2 < longest || pairs.length < Math.min(2, a.length, b.length)) return null;
  return new Map(pairs);
}
export function revise(piece, title, rawText) {
  const text = rawText.replace(/\r\n?/g, '\n');
  if (text === piece.text) return { piece: { ...piece, title }, removed: 0 };
  const old = piece.text.split('\n');
  const next = text.split('\n');
  // An exact line survives only when it has a single possible mapping.
  const indexes = list => {
    const out = new Map();
    list.forEach((v, i) => out.set(v, out.has(v) ? -1 : i));
    return out;
  };
  const nextIndexes = indexes(next);
  const exact = new Map();
  indexes(old).forEach((i, line) => {
    const j = nextIndexes.get(line);
    if (i !== -1 && j !== undefined && j !== -1) exact.set(i, j);
  });
  // Between exact anchors that stay in order, an equal number of changed lines on each
  // side pair up one-to-one; their cues follow the words that did not change.
  const anchors = [...exact].sort((x, y) => x[0] - y[0]);
  const chain = commonPairs(anchors, anchors.slice().sort((x, y) => x[1] - y[1]), (x, y) => x === y)
    .map(([k]) => anchors[k]);
  const edited = new Map();
  const bounds = [[-1, -1], ...chain, [old.length, next.length]];
  for (let k = 1; k < bounds.length; k++) {
    const from = [], to = [];
    for (let i = bounds[k - 1][0] + 1; i < bounds[k][0]; i++) if (!exact.has(i)) from.push(i);
    const used = new Set(exact.values());
    for (let j = bounds[k - 1][1] + 1; j < bounds[k][1]; j++) if (!used.has(j)) to.push(j);
    if (from.length !== to.length) continue;
    from.forEach((i, n) => {
      const map = alignWords(old[i], next[to[n]]);
      if (map) edited.set(i, { line: to[n], map });
    });
  }
  const marks = piece.marks.flatMap(m => {
    if (exact.has(m.line)) return [{ ...m, line: exact.get(m.line) }];
    const pair = edited.get(m.line);
    if (pair?.map.has(m.word)) return [{ ...m, line: pair.line, word: pair.map.get(m.word) }];
    return [];
  });
  return { piece: { ...piece, title, text, marks }, removed: piece.marks.length - marks.length };
}
export function stanzaGroups(text) {
  const result = [];
  let group = [];
  text.split('\n').forEach((line, i) => {
    if (/\S/u.test(line)) group.push(i);
    else if (group.length) { result.push(group); group = []; }
  });
  if (group.length) result.push(group);
  return result;
}

// Rough spoken length: words at the given pace plus the silences that were marked.
const PAUSE_SECONDS = { beat: 0.5, hold: 1.5, breath: 0.4, inhale: 0.4, exhale: 0.4, sigh: 0.8, stress: 0 };
export function estimateSeconds(piece, wpm) {
  const count = wordCount(piece.text);
  const pauses = piece.marks.reduce((n, mark) => n + (PAUSE_SECONDS[mark.kind] ?? 0), 0);
  return Math.round(count * 60 / wpm + pauses);
}
export function formatDuration(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function wordCount(text) {
  return text.split('\n').reduce((n, line) => n + tokens(line).filter(hasWord).length, 0);
}
