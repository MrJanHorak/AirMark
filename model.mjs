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
export const MAX_LIMIT = 7200, MIN_LIMIT = 5;
export const MAX_DELIVERIES = 12, MAX_DELIVERY_NAME = 40;
// A mark at word -1 sits at the start of its line, before the first word. Only pauses and
// breaths go there; stress always belongs to a word.
export const LINE_START = -1;
const lineWords = text => text.split('\n').map(l => tokens(l).filter(hasWord));
function parseMarks(text, list) {
  if (!Array.isArray(list) || list.length > LIMIT) throw new Error('Invalid cues');
  const words = lineWords(text);
  const known = new Set();
  const breathGaps = new Set();
  return list.map(m => {
    if (!m || typeof m.kind !== 'string' || !Object.hasOwn(CUES, m.kind) || !Number.isInteger(m.line) ||
        !Number.isInteger(m.word) || m.line < 0 || m.line >= words.length ||
        m.word < LINE_START || m.word >= words[m.line].length ||
        (m.word === LINE_START && (m.kind === 'stress' || !words[m.line].length))) throw new Error('Invalid cue');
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
    let part;
    if (m.part !== undefined) {
      const size = m.word >= 0 ? words[m.line][m.word].length : 0;
      if (m.kind !== 'stress' || !Array.isArray(m.part) || m.part.length !== 2 ||
          !m.part.every(Number.isInteger) || m.part[0] < 0 || m.part[0] >= m.part[1] || m.part[1] > size)
        throw new Error('Invalid stressed part');
      part = [m.part[0], m.part[1]];
    }
    const note = m.note?.trim();
    return { line: m.line, word: m.word, kind: m.kind, ...(part ? { part } : {}), ...(note ? { note } : {}) };
  });
}
export function parseBackup(value) {
  if (!value || value.version !== 1 || typeof value.title !== 'string' ||
      value.title.length > 100 || !validText(value.text)) throw new Error('Invalid AirMark backup');
  const marks = parseMarks(value.text, value.marks);
  const out = { version: 1, title: value.title, text: value.text, marks };
  if (value.limit !== undefined) {
    if (!Number.isInteger(value.limit) || value.limit < MIN_LIMIT || value.limit > MAX_LIMIT) throw new Error('Invalid time limit');
    out.limit = value.limit;
  }
  if (value.deliveries !== undefined) {
    const list = value.deliveries;
    if (!Array.isArray(list) || list.length < 2 || list.length > MAX_DELIVERIES ||
        !Number.isInteger(value.delivery) || value.delivery < 0 || value.delivery >= list.length)
      throw new Error('Invalid deliveries');
    const names = new Set();
    out.deliveries = list.map((entry, i) => {
      const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
      if (!name || name.length > MAX_DELIVERY_NAME || names.has(name.toLocaleLowerCase())) throw new Error('Invalid delivery name');
      names.add(name.toLocaleLowerCase());
      // The open delivery's marks live in `marks`; its copy in the list is not trusted.
      return { name, marks: i === value.delivery ? marks : parseMarks(value.text, entry.marks) };
    });
    out.delivery = value.delivery;
  }
  if (value.runs !== undefined) out.runs = parseRuns(value.runs);
  return out;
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
    const { note: _old, ...rest } = m;
    return { ...rest, ...(note ? { note } : {}) };
  }) };
}
// Stress just part of a word, given as [from, to) letter offsets; null stresses all of it.
export function setStressPart(piece, line, word, part) {
  return { ...piece, marks: piece.marks.map(m => {
    if (m.line !== line || m.word !== word || m.kind !== 'stress') return m;
    const { part: _old, ...rest } = m;
    return part ? { ...rest, part: [part[0], part[1]] } : rest;
  }) };
}

// Time limits are typed as m:ss, or as plain minutes ("3" or "2.5").
export function parseLimit(input) {
  const text = String(input ?? '').trim();
  if (!text) return null;
  let seconds;
  const clock = text.match(/^(\d{1,3}):([0-5]\d)$/);
  if (clock) seconds = Number(clock[1]) * 60 + Number(clock[2]);
  else if (/^\d{1,3}(\.\d+)?$/.test(text)) seconds = Math.round(Number(text) * 60);
  else return undefined;
  return seconds >= MIN_LIMIT && seconds <= MAX_LIMIT ? seconds : undefined;
}
export function withLimit(piece, seconds) {
  const { limit: _old, ...rest } = piece;
  return seconds ? { ...rest, limit: seconds } : rest;
}

// Deliveries: other sets of marks for the same words. `marks` is always the open one.
const deliveryList = piece => piece.deliveries ?? [{ name: 'First reading', marks: piece.marks }];
export function deliveryNames(piece) { return deliveryList(piece).map(entry => entry.name); }
export function currentDelivery(piece) { return piece.deliveries ? piece.delivery : 0; }
function storeOpen(piece) {
  if (!piece.deliveries) return piece;
  return { ...piece, deliveries: piece.deliveries.map((entry, i) => i === piece.delivery ? { ...entry, marks: piece.marks } : entry) };
}
export function addDelivery(piece, rawName, copyMarks = true) {
  const name = rawName.trim().slice(0, MAX_DELIVERY_NAME);
  const list = deliveryList(storeOpen(piece));
  if (!name || list.length >= MAX_DELIVERIES || list.some(entry => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
    throw new Error('Could not add that delivery');
  const marks = copyMarks ? piece.marks : [];
  return { ...piece, marks, deliveries: [...list, { name, marks }], delivery: list.length };
}
export function openDelivery(piece, index) {
  const list = deliveryList(storeOpen(piece));
  if (!piece.deliveries || index < 0 || index >= list.length) return piece;
  return { ...piece, deliveries: list, delivery: index, marks: list[index].marks };
}
export function renameDelivery(piece, rawName) {
  const name = rawName.trim().slice(0, MAX_DELIVERY_NAME);
  const list = deliveryList(storeOpen(piece));
  const at = currentDelivery(piece);
  if (!name || list.some((entry, i) => i !== at && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase()))
    throw new Error('Could not rename that delivery');
  return { ...piece, deliveries: list.map((entry, i) => i === at ? { ...entry, name } : entry), delivery: at };
}
export function removeDelivery(piece) {
  if (!piece.deliveries) return piece;
  const list = storeOpen(piece).deliveries.filter((_, i) => i !== piece.delivery);
  const next = Math.min(piece.delivery, list.length - 1);
  const { deliveries: _d, delivery: _i, ...rest } = piece;
  if (list.length === 1) return { ...rest, marks: list[0].marks };
  return { ...rest, deliveries: list, delivery: next, marks: list[next].marks };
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
  const oldWords = lineWords(piece.text), nextWords = lineWords(text);
  const carry = list => list.flatMap(m => {
    if (exact.has(m.line)) return [{ ...m, line: exact.get(m.line) }];
    const pair = edited.get(m.line);
    if (!pair) return [];
    if (m.word === LINE_START) return [{ ...m, line: pair.line }];
    if (!pair.map.has(m.word)) return [];
    const word = pair.map.get(m.word);
    const moved = { ...m, line: pair.line, word };
    // Letter offsets only make sense if the word is spelled exactly the same.
    if (moved.part && oldWords[m.line][m.word] !== nextWords[pair.line][word]) delete moved.part;
    return [moved];
  });
  const stored = storeOpen(piece);
  const marks = carry(piece.marks);
  const result = { ...piece, title, text, marks };
  if (stored.deliveries) result.deliveries = stored.deliveries.map((entry, i) =>
    ({ ...entry, marks: i === piece.delivery ? marks : carry(entry.marks) }));
  return { piece: result, removed: piece.marks.length - marks.length };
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

// Typed marks: standalone / and // become pauses, a standalone breath mark (ʼ ' ’ ✓) a
// breath, and *word* or _word_ stress (be*fore* stresses part of the word). A mark typed
// before the first word of a line goes at the line start.
const TYPED = new Map([['/', 'beat'], ['//', 'hold'], ['ʼ', 'breath'], ["'", 'breath'], ['’', 'breath'], ['✓', 'breath']]);
const letters = /[\p{L}\p{N}]/u;
function typedStress(token) {
  for (const marker of ['*', '_']) {
    const first = token.indexOf(marker), last = token.lastIndexOf(marker);
    if (first === -1 || first === last || token.split(marker).length !== 3) continue;
    const clean = token.slice(0, first) + token.slice(first + 1, last) + token.slice(last + 1);
    if (!hasWord(clean) || !letters.test(clean.slice(first, last - 1))) continue;
    const from = first, to = last - 1;
    const outside = clean.slice(0, from) + clean.slice(to);
    return { clean, part: letters.test(outside) ? [from, to] : null };
  }
  return null;
}
export function extractTypedMarks(source) {
  const marks = [];
  const lines = source.split('\n').map((line, li) => {
    const out = [];
    let words = 0, dropSpace = false;
    for (const token of tokens(line)) {
      const kind = TYPED.get(token);
      if (kind) {
        // Take the mark and the space before it; at the line start, the space after it.
        if (words && !hasWord(out[out.length - 1])) out.pop();
        dropSpace = !words;
        marks.push({ line: li, word: words - 1, kind });
        continue;
      }
      if (!hasWord(token)) { if (!dropSpace) out.push(token); dropSpace = false; continue; }
      dropSpace = false;
      const stress = typedStress(token);
      if (stress) marks.push({ line: li, word: words, kind: 'stress', ...(stress.part ? { part: stress.part } : {}) });
      out.push(stress ? stress.clean : token);
      words++;
    }
    return { text: out.join(''), words };
  });
  const text = lines.map(line => line.text).join('\n');
  // Later marks win: one mark per kind per gap, and one breath per gap.
  const placed = new Map();
  for (const mark of marks) {
    if (mark.word === LINE_START && !lines[mark.line].words) continue;
    const gap = mark.line + ':' + mark.word;
    const slot = BREATH_KINDS.includes(mark.kind) ? gap + ':breath' : gap + ':' + mark.kind;
    placed.delete(slot);
    placed.set(slot, mark);
  }
  return { text, marks: [...placed.values()] };
}
// Typed marks win over existing marks of the same kind (or any breath) at the same place.
export function mergeMarks(existing, added) {
  const slot = m => m.line + ':' + m.word + ':' + (BREATH_KINDS.includes(m.kind) ? 'breath' : m.kind);
  const taken = new Set(added.map(slot));
  return [...existing.filter(m => !taken.has(slot(m))), ...added];
}

// Runs: timed read-throughs saved from rehearsal, newest last. They give each piece its
// usual length and the performer's real pace, in place of a fixed words-per-minute guess.
export const MAX_RUNS = 30, MAX_RUN_SECONDS = 14_400;
function parseRuns(list) {
  if (!Array.isArray(list) || list.length > MAX_RUNS) throw new Error('Invalid runs');
  return list.map(run => {
    if (!run || !Number.isInteger(run.at) || run.at <= 0 || !Number.isInteger(run.seconds) ||
        run.seconds < 1 || run.seconds > MAX_RUN_SECONDS) throw new Error('Invalid run');
    if (run.delivery !== undefined && (typeof run.delivery !== 'string' || !run.delivery.trim() || run.delivery.length > MAX_DELIVERY_NAME))
      throw new Error('Invalid run delivery');
    return { at: run.at, seconds: run.seconds, ...(run.delivery ? { delivery: run.delivery } : {}) };
  });
}
const openDeliveryName = piece => piece.deliveries ? piece.deliveries[piece.delivery].name : undefined;
export function addRun(piece, seconds, at) {
  const run = { at, seconds: Math.max(1, Math.min(MAX_RUN_SECONDS, Math.round(seconds))) };
  const delivery = openDeliveryName(piece);
  if (delivery) run.delivery = delivery;
  return { ...piece, runs: [...(piece.runs ?? []), run].slice(-MAX_RUNS) };
}
export function removeRun(piece, at) {
  const runs = (piece.runs ?? []).filter(run => run.at !== at);
  const { runs: _old, ...rest } = piece;
  return runs.length ? { ...rest, runs } : rest;
}
// Runs of the open delivery only: a slow reading says nothing about the fast one. Runs saved
// before a piece had deliveries belong to its first delivery.
export function deliveryRuns(piece) {
  const runs = piece.runs ?? [];
  if (!piece.deliveries) return runs;
  const name = openDeliveryName(piece);
  const first = piece.deliveries[0].name;
  return runs.filter(run => (run.delivery ?? first) === name);
}
const median = list => {
  if (!list.length) return null;
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
// Usual length: the median of the last five runs of the open delivery.
export function typicalSeconds(piece) {
  const value = median(deliveryRuns(piece).slice(-5).map(run => run.seconds));
  return value === null ? null : Math.round(value);
}
// Real pace in words a minute: words over time spent speaking, after the marked pauses.
export function measuredWpm(piece) {
  const typical = typicalSeconds(piece);
  if (!typical) return null;
  const words = wordCount(piece.text);
  const pauses = piece.marks.reduce((n, mark) => n + (PAUSE_SECONDS[mark.kind] ?? 0), 0);
  const speaking = typical - pauses;
  if (words < 5 || speaking < 3) return null;
  return Math.round(words * 60 / speaking);
}
// The performer's pace across pieces: the median of each piece's measured pace.
export function overallWpm(pieces) {
  const value = median(pieces.map(measuredWpm).filter(Boolean));
  return value === null ? null : Math.round(value);
}
// Length to plan with: your usual run when you have one, otherwise the estimate.
export function plannedSeconds(piece, wpm) {
  return typicalSeconds(piece) ?? estimateSeconds(piece, wpm);
}
