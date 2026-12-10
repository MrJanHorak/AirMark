export const LIMIT = 18_000;
export const MAX_LINES = 300;
export const MAX_NOTE = 80;
export const CUES = {
  breath: { label: 'Breath', glyph: '/', hint: 'an unspecified breath' },
  inhale: { label: 'Inhale', glyph: '[in]', hint: 'take air' },
  exhale: { label: 'Exhale', glyph: '[out]', hint: 'release air' },
  sigh: { label: 'Sigh', glyph: '[sigh]', hint: 'let the release be heard' },
  beat: { label: 'Beat', glyph: '·', hint: 'a short pause' },
  hold: { label: 'Hold', glyph: '‖', hint: 'a longer silence, not a held breath' },
  stress: { label: 'Stress', glyph: '˃', hint: 'give a word weight' }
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
export function revise(piece, title, rawText) {
  const text = rawText.replace(/\r\n?/g, '\n');
  if (text === piece.text) return { piece: { ...piece, title }, removed: 0 };
  const old = piece.text.split('\n');
  const next = text.split('\n');
  const map = new Map();
  // An exact line survives only when it has a single possible mapping.
  const indexes = list => {
    const out = new Map();
    list.forEach((v, i) => out.set(v, out.has(v) ? -1 : i));
    return out;
  };
  const oldIndexes = indexes(old);
  const nextIndexes = indexes(next);
  oldIndexes.forEach((i, line) => {
    const j = nextIndexes.get(line);
    if (i !== -1 && j !== undefined && j !== -1) map.set(i, j);
  });
  const marks = piece.marks.flatMap(m => map.has(m.line) ? [{ ...m, line: map.get(m.line) }] : []);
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
