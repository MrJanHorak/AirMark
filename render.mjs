// Draws a piece's lines with their marks. Used by the editor, the stage and paper.
import { BREATH_KINDS, CUES, hasWord, keyFor, tokens } from './model.mjs';
import { el } from './dom.mjs';

const inlineKinds = [...BREATH_KINDS, 'beat', 'hold'];

export const LEGEND = [
  ['breath', 'Breath'], ['inhale', 'Inhale'], ['exhale', 'Exhale'], ['sigh', 'Sigh'],
  ['beat', 'Short pause'], ['hold', 'Long pause'], ['stress', 'Stress (underlined)']
];

export function markLabel(mark) {
  return CUES[mark.kind].label + (mark.note ? ': ' + mark.note : '');
}

export function lineIndices(piece) { return piece.text.split('\n').map((_, i) => i); }

function appendCue(target, mark, view) {
  const visualOnly = view === 'editor' || view === 'stage';
  if (mark.kind !== 'stress') {
    const glyph = CUES[mark.kind].glyph;
    const span = el('span', 'cue-mark cue-' + mark.kind + (glyph.length > 2 ? ' is-word' : ''), glyph);
    if (visualOnly) span.setAttribute('aria-hidden', 'true');
    target.append(span);
  }
  if (view === 'stage') target.append(el('span', 'screen-reader', ' (' + markLabel(mark) + ')'));
  if (mark.note) {
    const note = el('span', 'cue-note-inline', ' (' + mark.note + ')');
    if (visualOnly) note.setAttribute('aria-hidden', 'true');
    target.append(note);
  }
}

/**
 * view: 'editor' (words are buttons), 'stage', 'marked' (paper) or 'clean' (no marks).
 * In the editor, `onWord(line, word, token, marks)` runs when a word is chosen, and
 * `register(line, word, button, lineButtons)` lets the caller restore focus later.
 */
export function renderLines(target, piece, indices, view, { onWord, register } = {}) {
  const marksIndex = new Map(piece.marks.map(m => [keyFor(m.line, m.word, m.kind), m]));
  const showCues = view !== 'clean';
  const edit = view === 'editor';
  const lines = piece.text.split('\n');
  const fragment = document.createDocumentFragment();
  // Number only lines with words, so stanza breaks don't leave gaps in the count.
  const numbers = new Map();
  if (edit) lines.reduce((n, line, i) => /\S/u.test(line) ? (numbers.set(i, n + 1), n + 1) : n, 0);
  for (const i of indices) {
    const row = el('div', 'line');
    const words = [];
    if (edit && /\S/u.test(lines[i])) {
      const n = el('span', 'line-num', String(numbers.get(i)));
      n.setAttribute('aria-hidden', 'true');
      row.append(n);
    }
    let wi = 0;
    for (const token of tokens(lines[i])) {
      if (!hasWord(token)) { row.append(document.createTextNode(token)); continue; }
      const index = wi++;
      const get = kind => showCues ? marksIndex.get(keyFor(i, index, kind)) : undefined;
      const stress = get('stress');
      const word = el(edit ? 'button' : 'span', edit ? 'word' : '');
      if (stress) word.append(el('span', 'stressed', token));
      else word.textContent = token;
      const marks = [...(stress ? [stress] : []), ...inlineKinds.map(get).filter(Boolean)];
      for (const mark of marks) appendCue(word, mark, view);
      if (edit) {
        word.type = 'button';
        word.tabIndex = index === 0 ? 0 : -1;
        word.setAttribute('aria-label', [token, ...marks.map(markLabel)].join(', '));
        word.onclick = () => onWord?.(i, index, token, marks);
        word.onkeydown = event => {
          const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? words.length - 1
            : offset === undefined ? undefined : index + offset;
          if (next === undefined) return;
          event.preventDefault();
          if (words[next]) { words[index].tabIndex = -1; words[next].tabIndex = 0; words[next].focus(); }
        };
        words.push(word);
        register?.(i, index, word, words);
      }
      row.append(word);
    }
    fragment.append(row);
  }
  target.replaceChildren(fragment);
}
