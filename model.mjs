export const LIMIT = 18_000;
export const MAX_LINES = 300;
export const CUES = {
  breath: { label: 'Breath', glyph: '/', hint: 'a place to take air' },
  beat: { label: 'Beat', glyph: '·', hint: 'a short pause' },
  hold: { label: 'Hold', glyph: '‖', hint: 'a longer silence' },
  stress: { label: 'Stress', glyph: '˃', hint: 'give a word weight' }
};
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
  const marks = value.marks.map(m => {
    if (!m || typeof m.kind !== 'string' || !Object.hasOwn(CUES, m.kind) || !Number.isInteger(m.line) ||
        !Number.isInteger(m.word) || m.line < 0 || m.line >= counts.length ||
        m.word < 0 || m.word >= counts[m.line]) throw new Error('Invalid cue');
    const key = keyFor(m.line, m.word, m.kind);
    if (known.has(key)) throw new Error('Duplicate cue');
    known.add(key);
    return { line: m.line, word: m.word, kind: m.kind };
  });
  return { version: 1, title: value.title, text: value.text, marks };
}
export function toggleCue(piece, line, word, kind) {
  const match = m => m.line === line && m.word === word && m.kind === kind;
  return { ...piece, marks: piece.marks.some(match)
    ? piece.marks.filter(m => !match(m)) : [...piece.marks, { line, word, kind }] };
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
