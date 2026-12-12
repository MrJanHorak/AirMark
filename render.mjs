// Draws a piece's lines with their marks. Used by the editor, the stage and paper.
import { BREATH_KINDS, CUES, hasWord, keyFor, tokens } from './model.mjs';
import { el } from './dom.mjs';

const inlineKinds = [...BREATH_KINDS, 'beat', 'hold'];

export const LEGEND = [
  ['breath', 'Breath'], ['inhale', 'Inhale'], ['exhale', 'Exhale'], ['sigh', 'Sigh'],
  ['beat', 'Short pause'], ['hold', 'Long pause'], ['stress', 'Stress (underlined)']
];

export function markLabel(mark) {
  return CUES[mark.kind].label + (mark.part ? ' on part of the word' : '') + (mark.note ? ': ' + mark.note : '');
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

// Memorization levels for rehearsal: 0 every word, 1 about half hidden, 2 first letters,
// 3 marks only. Which words hide at level 1 is fixed per position, so each run is the same.
export const MEMORY_LEVELS = ['All words', 'Some words hidden', 'First letters', 'Marks only'];
const hiddenAtHalf = (line, index) => ((Math.imul(line + 1, 2654435761) ^ Math.imul(index + 7, 40503)) >>> 7) % 2 === 1;
export function memoryForm(token, level, line, index) {
  if (!level || (level === 1 && !hiddenAtHalf(line, index))) return null;
  if (level === 2) {
    const match = token.match(/^([^\p{L}\p{N}]*)([\p{L}\p{N}])[\p{L}\p{N}'’-]*(.*)$/u);
    if (match) return { hint: match[1] + match[2] + match[3] };
  }
  return { blank: Array.from(token).length };
}
function maskedWord(token, form) {
  const span = el('span', 'memory', form.hint ?? '');
  span.dataset.word = token;
  span.dataset.hint = form.hint ?? '';
  if (form.blank) { span.classList.add('is-blank'); span.style.setProperty('--letters', form.blank); }
  return span;
}

// The stressed letters of a word: all of it, or the [from, to) part the mark names.
function stressedWord(token, mark) {
  const [from, to] = mark.part ?? [0, token.length];
  const out = document.createDocumentFragment();
  if (from > 0) out.append(token.slice(0, from));
  out.append(el('span', 'stressed', token.slice(from, to)));
  if (to < token.length) out.append(token.slice(to));
  return out;
}

/**
 * view: 'editor' (words are buttons), 'stage', 'marked' (paper) or 'clean' (no marks).
 * In the editor, `onWord(line, word, token, marks)` runs when a word is chosen (word -1 is
 * the start of the line, chosen with the line number), and `register(line, word, button,
 * lineButtons)` lets the caller restore focus later. `headings` maps a line index to a
 * title shown above it, for a setlist rehearsed as one run.
 */
export function renderLines(target, piece, indices, view, { onWord, register, headings, memory = 0 } = {}) {
  const marksIndex = new Map(piece.marks.map(m => [keyFor(m.line, m.word, m.kind), m]));
  const showCues = view !== 'clean';
  const edit = view === 'editor';
  const lines = piece.text.split('\n');
  const fragment = document.createDocumentFragment();
  // Number only lines with words, so stanza breaks don't leave gaps in the count.
  const numbers = new Map();
  if (edit) lines.reduce((n, line, i) => /\S/u.test(line) ? (numbers.set(i, n + 1), n + 1) : n, 0);
  for (const i of indices) {
    if (headings?.has(i)) {
      const heading = el('p', 'run-title', headings.get(i));
      heading.dataset.headingFor = i;
      fragment.append(heading);
    }
    const row = el('div', 'line');
    row.dataset.line = i;
    const words = [];
    const marksAt = index => showCues
      ? inlineKinds.map(kind => marksIndex.get(keyFor(i, index, kind))).filter(Boolean) : [];
    const startMarks = marksAt(-1);
    if (edit && /\S/u.test(lines[i])) {
      // The line number doubles as the place to mark the start of the line.
      const n = el('button', 'line-num', String(numbers.get(i)));
      n.type = 'button';
      n.tabIndex = -1;
      n.setAttribute('aria-label', ['Start of line ' + numbers.get(i), ...startMarks.map(markLabel)].join(', '));
      n.onclick = () => onWord?.(i, -1, 'the start of line ' + numbers.get(i), startMarks);
      n.onkeydown = event => {
        if (event.key !== 'ArrowRight' || !words[0]) return;
        event.preventDefault(); n.tabIndex = -1; words[0].tabIndex = 0; words[0].focus();
      };
      words.start = n;
      row.append(n);
      register?.(i, -1, n, words);
    }
    let wi = 0;
    for (const token of tokens(lines[i])) {
      if (!hasWord(token)) { row.append(document.createTextNode(token)); continue; }
      const index = wi++;
      if (index === 0 && startMarks.length) {
        const start = el('span', 'line-start');
        for (const mark of startMarks) appendCue(start, mark, view);
        row.append(start);
      }
      const get = kind => showCues ? marksIndex.get(keyFor(i, index, kind)) : undefined;
      const stress = get('stress');
      const word = el(edit ? 'button' : 'span', edit ? 'word' : '');
      const form = edit ? null : memoryForm(token, memory, i, index);
      if (form) {
        const masked = maskedWord(token, form);
        if (stress) { const wrap = el('span', 'stressed'); wrap.append(masked); word.append(wrap); }
        else word.append(masked);
      } else if (stress) word.append(stressedWord(token, stress));
      else word.textContent = token;
      const marks = [...(stress ? [stress] : []), ...inlineKinds.map(get).filter(Boolean)];
      for (const mark of marks) appendCue(word, mark, view);
      if (edit) {
        word.type = 'button';
        word.tabIndex = index === 0 ? 0 : -1;
        word.setAttribute('aria-label', [token, ...marks.map(markLabel)].join(', '));
        word.onclick = () => onWord?.(i, index, token, marks);
        word.onkeydown = event => {
          if (event.key === 'ArrowLeft' && index === 0 && words.start) {
            event.preventDefault(); words[0].tabIndex = -1; words.start.tabIndex = 0; words.start.focus(); return;
          }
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
