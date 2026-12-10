import { BREATH_KINDS, CUES, LIMIT, MAX_LINES, hasWord, keyFor, parseBackup, revise, setCueNote, stanzaGroups, tokens, toggleCue, validText } from './model.mjs';

import { activePiece, addPiece, initialLibrary, libraryKey, LIBRARY_TAG, MAX_FILE_BYTES, MAX_PIECES, openPiece, parseLibrary, readLibrary, replaceActive } from './library.mjs';
import { mountPacing } from './pacing.mjs';
import { mountAppearance } from './appearance.mjs';
import { clampSpeed, DEFAULT_SCROLL_SPEED, mountPrompter } from './prompter.mjs';

const $ = id => document.getElementById(id);
let library = initialLibrary();
let piece = activePiece(library);
let currentCue = 'breath';
let selectedBreath = 'breath';
let noteMode = false;
let noteTarget = null;
let wordsOnly = false;
let rehearsalMode = 'teleprompter';
let storageAvailable = true;
let storageConflict = false;
let lastStored = null;
let openingNotice = '';
let mode = 'edit';
let stanza = 0;
const past = [];
const future = [];
const selectors = new Map();
const resetPacing = mountPacing($('stage'));
mountAppearance();
const scrollLabels = { ready: 'Start scrolling', running: 'Pause scrolling', paused: 'Resume scrolling', finished: 'Play again' };
const scrollStates = { ready: 'Ready', running: 'Scrolling', paused: 'Paused', finished: 'End of poem' };
const prompter = mountPrompter($('stage-reader'), phase => {
  $('scroll-toggle').textContent = scrollLabels[phase];
  $('scroll-status').textContent = scrollStates[phase];
});
const speedKey = 'airmark.scroll-speed.v1';
let savedSpeed = DEFAULT_SCROLL_SPEED;
try { savedSpeed = clampSpeed(localStorage.getItem(speedKey)); } catch {}
function setScrollSpeed(value) {
  const speed = clampSpeed(value);
  prompter.setSpeed(speed);
  $('scroll-speed').value = speed;
  $('scroll-speed-value').textContent = speed;
  $('scroll-speed').setAttribute('aria-valuetext', speed + ' of 10');
}
setScrollSpeed(savedSpeed);
$('scroll-speed').oninput = event => {
  const speed = clampSpeed(event.target.value);
  setScrollSpeed(speed);
  try { localStorage.setItem(speedKey, String(speed)); } catch {}
};
$('scroll-toggle').onclick = () => prompter.toggle();
$('scroll-reset').onclick = () => { prompter.reset(); $('scroll-toggle').focus(); };

try {
  lastStored = localStorage.getItem(libraryKey);
  try {
    const saved = readLibrary(localStorage);
    library = saved.library;
    piece = activePiece(library);
    if (saved.migrated) {
      persist();
      openingNotice = 'Your earlier piece is now in the library.';
    }
  } catch {
    openingNotice = 'The saved library could not be opened. You can restore a backup.';
    // Don't overwrite an unreadable library just because the sample is open.
    if (lastStored !== null) storageConflict = true;
  }
} catch { storageAvailable = false; }

function el(name, classes, text) {
  const element = document.createElement(name);
  if (classes) element.className = classes;
  if (text !== undefined) element.textContent = text;
  return element;
}
function say(message) { $('notice').textContent = message; }
function cueCount() { return piece.marks.length; }
function title() { return piece.title || 'Untitled piece'; }
function persist({ replaceStored = false } = {}) {
  library = replaceActive(library, piece);
  try {
    const saved = localStorage.getItem(libraryKey);
    if (!replaceStored && (storageConflict || saved !== lastStored)) {
      storageConflict = true;
      return;
    }
    const next = JSON.stringify(library);
    localStorage.setItem(libraryKey, next);
    lastStored = next;
    storageAvailable = true;
    storageConflict = false;
  } catch { storageAvailable = false; }
}
function remember(next) {
  past.push(piece);
  if (past.length > 35) past.shift();
  piece = next;
  future.length = 0;
  persist();
}
function swap(next, { replaceStored = false } = {}) {
  library = next;
  piece = activePiece(library);
  past.length = 0;
  future.length = 0;
  persist({ replaceStored });
}
function makeId() {
  const values = crypto.getRandomValues(new Uint32Array(2));
  return 'piece-' + Array.from(values, n => n.toString(16).padStart(8, '0')).join('');
}
function labelFor(entry) { return entry.piece.title || 'Untitled piece'; }
function renderLibrary() {
  $('piece-count').textContent = String(library.pieces.length).padStart(2, '0');
  const list = $('piece-index');
  const curr = document.activeElement?.dataset.piece;
  list.replaceChildren(...library.pieces.map((entry, index) => {
    const button = el('button', 'piece-link');
    button.type = 'button';
    button.dataset.piece = entry.id;
    if (entry.id === library.activeId) button.setAttribute('aria-current', 'true');
    const serial = el('span', 'piece-no', String(index + 1).padStart(2, '0'));
    serial.setAttribute('aria-hidden', 'true');
    button.append(serial, el('span', '', labelFor(entry)));
    button.onclick = () => {
      if (entry.id !== library.activeId) swap(openPiece(library, entry.id));
      closeLibrary();
      updateEditor();
      $('piece-title').focus();
      say('Opened ' + labelFor(entry) + '.');
    };
    return button;
  }));
  if (curr) Array.from(list.children).find(button => button.dataset.piece === curr)?.focus();
}
function closeLibrary() {
  $('library-panel').classList.remove('is-open');
  $('library-toggle').setAttribute('aria-expanded', 'false');
}
$('library-toggle').onclick = () => {
  const opened = $('library-panel').classList.toggle('is-open');
  $('library-toggle').setAttribute('aria-expanded', String(opened));
};

const palette = $('palette');
const breathGroup = el('div', 'breath-group');
const breathButton = toolButton('breath', () => {
  noteMode = false;
  currentCue = selectedBreath;
  updatePalette();
});
const types = el('details', 'breath-types');
const summary = el('summary', '', '⌄');
summary.setAttribute('aria-label', 'Choose breath type');
types.append(summary);
const choices = el('div', 'breath-choices');
for (const kind of BREATH_KINDS) {
  const button = el('button', 'breath-option');
  button.type = 'button';
  button.dataset.breath = kind;
  button.append(el('span', 'choice-mark', CUES[kind].glyph),
    el('span', '', kind === 'breath' ? 'Breath (generic)' : CUES[kind].label));
  button.onclick = () => {
    selectedBreath = kind;
    currentCue = kind;
    noteMode = false;
    types.open = false;
    updatePalette();
    breathButton.focus();
  };
  choices.append(button);
}
types.append(choices);
breathGroup.append(breathButton, types);
palette.append(breathGroup);
for (const kind of ['beat', 'hold', 'stress']) {
  palette.append(toolButton(kind, () => {
    currentCue = kind;
    noteMode = false;
    updatePalette();
  }));
}
function toolButton(kind, click) {
  const button = el('button', 'cue-button');
  button.type = 'button';
  button.dataset.cue = kind;
  button.onclick = click;
  const icon = el('span', '', CUES[kind].glyph);
  icon.setAttribute('aria-hidden', 'true');
  const copy = el('span');
  copy.append(el('strong', '', CUES[kind].label), el('small', '', CUES[kind].hint));
  button.append(icon, copy);
  return button;
}
function updatePalette() {
  const selected = CUES[selectedBreath];
  breathButton.querySelector('span:first-child').textContent = selected.glyph;
  breathButton.querySelector('strong').textContent = selected.label;
  breathButton.querySelector('small').textContent = selected.hint;
  for (const button of palette.querySelectorAll('[data-cue]')) {
    const active = button.dataset.cue === 'breath' ? BREATH_KINDS.includes(currentCue) : button.dataset.cue === currentCue;
    button.setAttribute('aria-pressed', String(!noteMode && active));
  }
  for (const option of choices.children)
    option.setAttribute('aria-pressed', String(option.dataset.breath === selectedBreath));
  $('cue-note-mode').setAttribute('aria-pressed', String(noteMode));
  $('cue-hint').textContent = noteMode
    ? 'Choose a word that already has a cue to add or edit its delivery note.'
    : 'Choose a cue, then a word. Arrow keys move within a line; Enter or Space applies the cue.';
}
$('cue-note-mode').onclick = () => { noteMode = !noteMode; updatePalette(); };
types.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.preventDefault();
  types.open = false;
  summary.focus();
});
document.addEventListener('click', event => {
  if (!types.contains(event.target)) types.open = false;
});
function cueIndex() {
  return new Map(piece.marks.map(m => [keyFor(m.line, m.word, m.kind), m]));
}
const inlineKinds = [...BREATH_KINDS, 'beat', 'hold'];
function markLabel(mark) {
  return CUES[mark.kind].label + (mark.note ? ': ' + mark.note : '');
}
function appendCue(target, mark, view) {
  if (mark.kind !== 'stress') {
    const glyph = el('span', 'cue-mark', CUES[mark.kind].glyph);
    if (view === 'editor' || view === 'stage') glyph.setAttribute('aria-hidden', 'true');
    target.append(glyph);
  }
  if (view === 'stage') target.append(el('span', 'screen-reader', ' (' + markLabel(mark) + ')'));
  if (mark.note) {
    const note = el('span', 'cue-note-inline', ' (' + mark.note + ')');
    if (view === 'editor' || view === 'stage') note.setAttribute('aria-hidden', 'true');
    target.append(note);
  }
}
function openCueNote(line, word, token, marks) {
  if (!marks.length) { say('Mark this word before adding a delivery note.'); return; }
  noteTarget = { line, word, marks };
  $('cue-note-word').textContent = 'On “' + token + '”';
  const select = $('cue-note-kind');
  select.replaceChildren(...marks.map(mark => {
    const option = el('option', '', CUES[mark.kind].label);
    option.value = mark.kind;
    return option;
  }));
  function showNote() {
    $('cue-note-text').value = marks.find(mark => mark.kind === select.value)?.note ?? '';
  }
  select.onchange = showNote;
  showNote();
  $('cue-dialog').showModal();
  $('cue-note-text').focus();
}
$('cancel-cue-note').onclick = () => $('cue-dialog').close();
$('cue-form').onsubmit = event => {
  event.preventDefault();
  if (!noteTarget) return;
  const { line, word } = noteTarget;
  remember(setCueNote(piece, line, word, $('cue-note-kind').value, $('cue-note-text').value));
  $('cue-dialog').close();
  updateEditor([line, word]);
  say('Cue note updated.');
};
$('cue-dialog').addEventListener('close', () => { noteTarget = null; });
function renderLines(target, indices, view, marksIndex = cueIndex()) {
  const showCues = view !== 'clean';
  const edit = view === 'editor';
  const lines = piece.text.split('\n');
  const fragment = document.createDocumentFragment();
  for (const i of indices) {
    const row = el('div', 'line');
    const words = [];
    if (edit && /\S/u.test(lines[i])) {
      const n = el('span', 'line-num', String(i + 1).padStart(2, '0'));
      n.setAttribute('aria-hidden', 'true');
      row.append(n);
    }
    let wi = 0;
    for (const token of tokens(lines[i])) {
      if (!hasWord(token)) { row.append(document.createTextNode(token)); continue; }
      const index = wi++;
      const get = kind => showCues ? marksIndex.get(keyFor(i, index, kind)) : undefined;
      const stress = get('stress');
      const b = el(edit ? 'button' : 'span', edit ? 'word' : '');
      if (stress) b.append(el('span', 'stressed', token));
      else b.textContent = token;
      const after = inlineKinds.map(get).filter(Boolean);
      const marks = [...(stress ? [stress] : []), ...after];
      if (edit) {
        b.type = 'button';
        b.tabIndex = index === 0 ? 0 : -1;
        b.setAttribute('aria-label', [token, ...marks.map(markLabel)].join(', '));
        for (const mark of marks) appendCue(b, mark, view);
        b.onclick = () => {
          if (noteMode) { openCueNote(i, index, token, marks); return; }
          const kind = currentCue;
          const wasSet = Boolean(get(kind));
          remember(toggleCue(piece, i, index, kind));
          updateEditor([i, index]);
          say(CUES[kind].label + (wasSet ? ' removed.' : ' added.'));
        };
        b.onkeydown = event => {
          const offset = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? words.length - 1
            : offset === undefined ? undefined : index + offset;
          if (next === undefined) return;
          event.preventDefault();
          if (words[next]) { words[index].tabIndex = -1; words[next].tabIndex = 0; words[next].focus(); }
        };
        words.push(b);
        selectors.set(i + ':' + index, [b, words]);
      } else {
        for (const mark of marks) appendCue(b, mark, view);
      }
      row.append(b);
    }
    fragment.append(row);
  }
  target.replaceChildren(fragment);
}
function lineIndices() { return piece.text.split('\n').map((_, i) => i); }
function updateEditor(focus) {
  $('piece-title').textContent = title();
  const lines = lineIndices();
  const groups = stanzaGroups(piece.text).length;
  $('piece-meta').textContent = groups + (groups === 1 ? ' stanza' : ' stanzas') + '  /  ' +
    cueCount() + (cueCount() === 1 ? ' cue' : ' cues');
  $('save-status').textContent = storageConflict ? 'Save paused · export to keep edits'
    : storageAvailable ? 'On this browser' : 'Not saved · export to keep edits';
  renderLibrary();
  selectors.clear();
  renderLines($('score'), lines, 'editor');
  $('undo').disabled = past.length === 0;
  $('redo').disabled = future.length === 0;
  updatePalette();
  const spot = focus && selectors.get(focus.join(':'));
  if (spot) {
    const [button, siblings] = spot;
    for (const s of siblings) s.tabIndex = s === button ? 0 : -1;
    button.focus({ preventScroll: true });
  }
}
$('undo').onclick = () => {
  if (!past.length) return;
  future.push(piece);
  piece = past.pop();
  persist(); updateEditor();
  if ($('undo').disabled) $('redo').focus();
  say('Change undone.');
};
$('redo').onclick = () => {
  if (!future.length) return;
  past.push(piece);
  piece = future.pop();
  persist(); updateEditor();
  if ($('redo').disabled) $('undo').focus();
  say('Change restored.');
};
function openDraft(which) {
  if (which === 'new' && library.pieces.length >= MAX_PIECES) {
    say('The notebook can hold up to ' + MAX_PIECES + ' pieces. Export your library before changing it.');
    return;
  }
  mode = which;
  const editing = which === 'edit';
  $('edit-heading').textContent = editing ? 'Edit words' : 'New piece';
  $('draft-title').value = editing ? piece.title : '';
  $('draft-text').value = editing ? piece.text : '';
  $('edit-note').textContent = editing
    ? 'Changed lines or repeated lines whose cues can’t be safely placed may lose their marks. You can undo the edit.'
    : 'Your other pieces stay in the library.';
  $('edit-error').textContent = '';
  $('edit-dialog').showModal();
  $(editing ? 'draft-text' : 'draft-title').focus();
}
$('new').onclick = () => openDraft('new');
$('edit').onclick = () => openDraft('edit');
$('cancel-edit').onclick = () => $('edit-dialog').close();
$('edit-form').onsubmit = event => {
  event.preventDefault();
  const text = $('draft-text').value.replace(/\r\n?/g, '\n');
  const newTitle = $('draft-title').value.trim();
  if (!validText(text)) {
    $('edit-error').textContent = 'Enter some words, up to ' + LIMIT.toLocaleString() + ' characters and ' + MAX_LINES + ' lines.';
    return;
  }
  const editing = mode === 'edit';
  const result = editing ? revise(piece, newTitle, text) :
    { piece: { version: 1, title: newTitle, text, marks: [] }, removed: 0 };
  if (editing) remember(result.piece);
  else swap(addPiece(library, makeId(), result.piece));
  $('edit-dialog').close();
  closeLibrary();
  updateEditor();
  if (!editing) $('piece-title').focus();
  say(result.removed ? result.removed + (result.removed === 1 ? ' cue was' : ' cues were') +
    ' cleared on lines that could not be matched safely. Re-mark them or undo the edit.' : 'Score ready.');
};
function renderRehearsal({ top = true } = {}) {
  const reader = $('stage-reader');
  const held = reader.scrollTop;
  const groups = stanzaGroups(piece.text);
  const automatic = rehearsalMode === 'teleprompter';
  reader.dataset.mode = rehearsalMode;
  $('stage-title').textContent = title();
  $('stage-count').textContent = automatic ? 'COMPLETE POEM' : 'STANZA ' + (stanza + 1) + ' / ' + groups.length;
  renderLines($('stage-lines'), automatic ? lineIndices() : groups[stanza] ?? [], wordsOnly ? 'clean' : 'stage');
  $('stage-clean').setAttribute('aria-pressed', String(wordsOnly));
  $('prev').disabled = stanza === 0;
  $('next').disabled = stanza >= groups.length - 1;
  $('auto-controls').hidden = !automatic;
  $('manual-controls').hidden = automatic;
  $('stage-mode').value = rehearsalMode;
  prompter.resize();
  reader.scrollTop = top ? 0 : held;
}
function moveStanza(delta) {
  const next = stanza + delta;
  if (next < 0 || next >= stanzaGroups(piece.text).length) return;
  const active = document.activeElement;
  stanza = next;
  renderRehearsal();
  if (active?.disabled) $(active.id === 'next' ? 'prev' : 'next').focus();
}
const legendEntries = [
  ['breath', 'Breath'], ['inhale', 'Inhale'], ['exhale', 'Exhale'], ['sigh', 'Sigh'],
  ['beat', 'Short pause'], ['hold', 'Long pause'], ['stress', 'Stress']
];
function legendGlyph(kind) {
  return kind === 'stress' ? el('span', 'legend-word', 'word') : el('span', 'legend-glyph', CUES[kind].glyph);
}
for (const [kind, label] of legendEntries) {
  const entry = el('li');
  entry.append(legendGlyph(kind), el('span', '', label));
  $('legend-list').append(entry);
}
$('stage-clean').onclick = () => {
  prompter.pause();
  wordsOnly = !wordsOnly;
  renderRehearsal({ top: false });
};
$('stage-mode').onchange = event => {
  prompter.reset();
  rehearsalMode = event.target.value === 'manual' ? 'manual' : 'teleprompter';
  renderRehearsal();
};
$('rehearse').onclick = () => {
  stanza = 0;
  wordsOnly = false;
  $('stage-key').open = false;
  rehearsalMode = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'manual' : 'teleprompter';
  $('stage').showModal();
  prompter.reset();
  renderRehearsal();
  $(rehearsalMode === 'teleprompter' ? 'scroll-toggle' : 'stage-reader').focus();
};
$('close-stage').onclick = () => $('stage').close();
$('stage').addEventListener('close', () => { prompter.reset(); resetPacing(); });
$('prev').onclick = () => moveStanza(-1);
$('next').onclick = () => moveStanza(1);
$('stage').onkeydown = event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest('button,input,select,summary,textarea,a,[contenteditable=true]')) return;
  if (rehearsalMode === 'teleprompter' && event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) prompter.toggle();
  }
  if (rehearsalMode === 'manual' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault(); moveStanza(event.key === 'ArrowLeft' ? -1 : 1);
  }
};

function download(value, name) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = el('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
$('backup').onclick = () => {
  download(library, 'AirMark-library.airmark.json');
  say('Library export started.');
};
$('backup-piece').onclick = () => {
  const name = title().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'airmark';
  download(piece, name + '.airmark.json');
  say('Piece export started.');
};
$('restore').onclick = () => $('backup-input').click();
$('backup-input').onchange = async event => {
  const input = event.target;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_FILE_BYTES) throw new Error('Too large');
    const record = JSON.parse(await file.text());
    if (record?.kind === LIBRARY_TAG) {
      const loaded = parseLibrary(record);
      if (!window.confirm('Replace this browser’s AirMark library with the backup? Cancel to export your current library first.')) return;
      swap(loaded, { replaceStored: true });
      say('Library restored.');
    } else {
      const loaded = parseBackup(record);
      if (library.pieces.length >= MAX_PIECES) {
        say('This notebook is full. Export it before restoring a different library.');
        return;
      }
      swap(addPiece(library, makeId(), loaded));
      say('Piece added to your library.');
    }
    closeLibrary();
    updateEditor();
    $('piece-title').focus();
  } catch { say('Could not read that AirMark backup. Your library is unchanged.'); }
};
window.addEventListener('storage', event => {
  if (event.key !== libraryKey && event.key !== null) return;
  storageConflict = true;
  $('save-status').textContent = 'Save paused · export to keep edits';
  say('The library changed in another tab. Reload for the latest copy, or export first to keep edits from this tab.');
});
function printPiece(marked) {
  $('print-dialog').close();
  const heading = el('h1', '', title());
  const paper = $('paper-copy');
  paper.replaceChildren(heading);
  if (marked && piece.marks.length) {
    const used = new Set(piece.marks.map(mark => mark.kind));
    const key = el('p', 'print-key');
    key.textContent = legendEntries.filter(([kind]) => used.has(kind))
      .map(([kind, label]) => kind === 'stress' ? 'underlined word: stress' : CUES[kind].glyph + ' ' + label.toLowerCase())
      .join('   /   ');
    paper.append(key);
  }
  const words = el('div');
  renderLines(words, lineIndices(), marked ? 'marked' : 'clean');
  paper.append(words);
  window.print();
}
$('print').onclick = () => $('print-dialog').showModal();
$('cancel-print').onclick = () => $('print-dialog').close();
$('print-clean').onclick = () => printPiece(false);
$('print-marked').onclick = () => printPiece(true);
// Browser-triggered printing should also have useful content.
window.addEventListener('beforeprint', () => {
  if ($('paper-copy').children.length) return;
  const paper = $('paper-copy');
  paper.append(el('h1', '', title()));
  const words = el('div');
  renderLines(words, lineIndices(), 'clean');
  paper.append(words);
});
window.addEventListener('afterprint', () => $('paper-copy').replaceChildren());

updateEditor();
if (openingNotice) say(openingNotice);
