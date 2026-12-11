import { BREATH_KINDS, CUES, LIMIT, MAX_LINES, estimateSeconds, formatDuration, hasWord, keyFor, parseBackup, revise, setCueNote, stanzaGroups, tokens, toggleCue, validText, wordCount } from './model.mjs';

import { activePiece, addPiece, initialLibrary, libraryKey, LIBRARY_TAG, MAX_FILE_BYTES, MAX_PIECES, movePiece, openPiece, parseLibrary, readLibrary, removePiece, replaceActive } from './library.mjs';
import { mountPacing } from './pacing.mjs';
import { mountAppearance } from './appearance.mjs';
import { clampWpm, DEFAULT_WPM, mountPrompter } from './prompter.mjs';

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
const scrollLabels = { ready: 'Start', running: 'Pause', paused: 'Resume', finished: 'Again' };
const scrollStates = { ready: 'Ready', running: 'Scrolling', paused: 'Paused', finished: 'End of poem' };
// Pixels the reader must travel per spoken word on this screen at this text size.
function pixelsPerWord() {
  const words = wordCount(piece.text);
  return words ? $('stage-lines').offsetHeight / words : 0;
}
const prompter = mountPrompter($('stage-reader'), phase => {
  $('scroll-toggle').textContent = scrollLabels[phase];
  $('scroll-status').textContent = scrollStates[phase];
}, pixelsPerWord);
const wpmKey = 'airmark.wpm.v1';
let wpm = DEFAULT_WPM;
try { wpm = clampWpm(localStorage.getItem(wpmKey)); } catch {}
function setWpm(value) {
  wpm = clampWpm(value);
  prompter.setWpm(wpm);
  $('scroll-speed').value = wpm;
  $('scroll-speed-value').textContent = wpm;
  $('scroll-speed').setAttribute('aria-valuetext', wpm + ' words per minute');
}
setWpm(wpm);
$('scroll-speed').oninput = event => {
  setWpm(event.target.value);
  try { localStorage.setItem(wpmKey, String(wpm)); } catch {}
};
$('scroll-toggle').onclick = () => prompter.toggle();
$('scroll-reset').onclick = () => { prompter.reset(); $('scroll-toggle').focus(); };

// Display preferences for rehearsal, kept per browser.
const stagePrefsKey = 'airmark.stage.v1';
let stagePrefs = { scale: 1, mirror: false, light: false };
try { stagePrefs = { ...stagePrefs, ...JSON.parse(localStorage.getItem(stagePrefsKey) ?? '{}') }; } catch {}
function applyStagePrefs(save = true) {
  stagePrefs.scale = Math.round(Math.min(1.8, Math.max(0.6, Number(stagePrefs.scale) || 1)) * 10) / 10;
  $('stage').style.setProperty('--scale', stagePrefs.scale);
  $('stage').classList.toggle('is-light', Boolean(stagePrefs.light));
  $('stage-reader').classList.toggle('is-mirrored', Boolean(stagePrefs.mirror));
  $('mirror').setAttribute('aria-pressed', String(Boolean(stagePrefs.mirror)));
  $('stage-light').setAttribute('aria-pressed', String(Boolean(stagePrefs.light)));
  $('size-down').disabled = stagePrefs.scale <= 0.6;
  $('size-up').disabled = stagePrefs.scale >= 1.8;
  if (save) try { localStorage.setItem(stagePrefsKey, JSON.stringify(stagePrefs)); } catch {}
  prompter.resize();
}
function resizeText(delta) {
  const reader = $('stage-reader');
  const ratio = reader.scrollTop / Math.max(1, reader.scrollHeight);
  stagePrefs.scale += delta;
  applyStagePrefs();
  prompter.jumpTo(ratio * reader.scrollHeight);
}
$('size-down').onclick = () => resizeText(-0.1);
$('size-up').onclick = () => resizeText(0.1);
$('mirror').onclick = () => { stagePrefs.mirror = !stagePrefs.mirror; applyStagePrefs(); };
$('stage-light').onclick = () => { stagePrefs.light = !stagePrefs.light; applyStagePrefs(); };
applyStagePrefs(false);

// Keep the screen awake while rehearsing, so a phone on a stand does not lock mid-poem.
let wakeLock = null;
async function holdScreen() {
  if (!('wakeLock' in navigator) || !$('stage').open || document.hidden) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch {}
}
function releaseScreen() { wakeLock?.release().catch(() => {}); wakeLock = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('stage').open && !wakeLock) holdScreen(); });

try {
  lastStored = localStorage.getItem(libraryKey);
  try {
    const saved = readLibrary(localStorage);
    library = saved.library;
    piece = activePiece(library);
    if (saved.migrated) {
      persist();
      openingNotice = 'Your earlier piece is now in Pieces.';
    }
  } catch {
    openingNotice = 'Your saved pieces couldn’t be read. Import a backup to get them back.';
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
function labelFor(entry) { return entry.piece.title || 'Untitled'; }
function renderLibrary() {
  const list = $('piece-index');
  const focused = document.activeElement?.closest?.('#piece-index [data-piece]');
  const keep = focused && { id: focused.dataset.piece, role: focused.dataset.role };
  const last = library.pieces.length - 1;
  list.replaceChildren(...library.pieces.map((entry, index) => {
    const item = el('li');
    const button = el('button', 'piece-link', labelFor(entry));
    button.type = 'button';
    button.dataset.piece = entry.id;
    button.dataset.role = 'open';
    const open = entry.id === library.activeId;
    if (open) button.setAttribute('aria-current', 'true');
    button.onclick = () => {
      if (!open) swap(openPiece(library, entry.id));
      closeLibrary();
      updateEditor();
      $('piece-title').focus();
      say('Opened ' + labelFor(entry) + '.');
    };
    item.append(button);
    if (open && library.pieces.length > 1) {
      for (const [role, delta, glyph, name] of [['up', -1, '↑', 'Move up'], ['down', 1, '↓', 'Move down']]) {
        const move = el('button', 'move', glyph);
        move.type = 'button';
        move.dataset.piece = entry.id;
        move.dataset.role = role;
        move.setAttribute('aria-label', name + ': ' + labelFor(entry));
        move.disabled = delta < 0 ? index === 0 : index === last;
        move.onclick = () => { library = movePiece(library, entry.id, delta); persist(); renderLibrary(); };
        item.append(move);
      }
    }
    return item;
  }));
  if (keep) {
    const again = list.querySelector(`[data-piece="${keep.id}"][data-role="${keep.role}"]`);
    (again && !again.disabled ? again : list.querySelector(`[data-piece="${keep.id}"]`))?.focus();
  }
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
const summary = el('summary', '', '▾');
summary.setAttribute('aria-label', 'Choose breath type');
types.append(summary);
const choices = el('div', 'breath-choices');
for (const kind of BREATH_KINDS) {
  const button = el('button', 'breath-option');
  button.type = 'button';
  button.dataset.breath = kind;
  button.append(el('span', 'choice-mark', CUES[kind].glyph),
    el('span', '', kind === 'breath' ? 'Breath, any kind' : CUES[kind].label));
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
  const icon = el('span', glyphClass(kind), kind === 'stress' ? 'ab' : CUES[kind].glyph);
  icon.setAttribute('aria-hidden', 'true');
  const copy = el('span');
  copy.append(el('strong', '', CUES[kind].label), el('small', '', CUES[kind].hint));
  button.append(icon, copy);
  return button;
}
function glyphClass(kind) {
  return 'glyph' + (kind === 'stress' ? ' is-stress' : CUES[kind].glyph.length > 2 ? ' is-word' : '');
}
function updatePalette() {
  const selected = CUES[selectedBreath];
  const icon = breathButton.querySelector('span:first-child');
  icon.textContent = selected.glyph;
  icon.className = glyphClass(selectedBreath);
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
    ? 'Tap a marked word to write or change its note.'
    : 'Pick a mark, then tap a word. Arrow keys move along a line; Enter places the mark.';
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
    const glyph = el('span', 'cue-mark cue-' + mark.kind + (CUES[mark.kind].glyph.length > 2 ? ' is-word' : ''), CUES[mark.kind].glyph);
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
  if (!marks.length) { say('Mark this word first, then add a note to the mark.'); return; }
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
  say('Note saved.');
};
$('cue-dialog').addEventListener('close', () => { noteTarget = null; });
function renderLines(target, indices, view, marksIndex = cueIndex()) {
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
  $('piece-meta').textContent = groups + (groups === 1 ? ' stanza, ' : ' stanzas, ') +
    cueCount() + (cueCount() === 1 ? ' mark' : ' marks') + ', about ' +
    formatDuration(estimateSeconds(piece, wpm)) + ' spoken at ' + wpm + ' words a minute';
  $('save-status').textContent = storageConflict ? 'Saving paused. Export to keep these edits.'
    : storageAvailable ? 'Saved in this browser' : 'Not saved. Export to keep these edits.';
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
    say('AirMark holds up to ' + MAX_PIECES + ' pieces. Delete one to start another.');
    return;
  }
  mode = which;
  const editing = which === 'edit';
  $('edit-heading').textContent = editing ? 'Edit words' : 'New piece';
  $('delete-piece').hidden = !editing;
  $('draft-title').value = editing ? piece.title : '';
  $('draft-text').value = editing ? piece.text : '';
  $('edit-note').textContent = editing
    ? 'Marks stay on words you don’t change. A line you rewrite loses its marks; Undo brings them back.'
    : 'Paste or type the words. Line breaks and stanza gaps are kept as you write them.';
  $('edit-error').textContent = '';
  $('edit-dialog').showModal();
  $(editing ? 'draft-text' : 'draft-title').focus();
}
$('new').onclick = () => openDraft('new');
$('edit').onclick = () => openDraft('edit');
$('cancel-edit').onclick = () => $('edit-dialog').close();
$('delete-piece').onclick = () => {
  const name = title();
  if (!window.confirm('Delete “' + name + '”? This can’t be undone. Export it first if you might want it back.')) return;
  swap(removePiece(library, library.activeId));
  $('edit-dialog').close();
  updateEditor();
  $('piece-title').focus();
  say('Deleted ' + name + '.');
};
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
  say(result.removed ? result.removed + (result.removed === 1 ? ' mark was' : ' marks were') +
    ' removed from words you changed. Undo brings them back.' : editing ? 'Saved.' : 'New piece ready to mark.');
};
function renderRehearsal({ top = true } = {}) {
  const reader = $('stage-reader');
  const held = reader.scrollTop;
  const groups = stanzaGroups(piece.text);
  const automatic = rehearsalMode === 'teleprompter';
  reader.dataset.mode = rehearsalMode;
  $('stage-title').textContent = title();
  $('stage-count').textContent = automatic ? '' : 'Stanza ' + (stanza + 1) + ' of ' + groups.length;
  renderLines($('stage-lines'), automatic ? lineIndices() : groups[stanza] ?? [], wordsOnly ? 'clean' : 'stage');
  if (automatic) groups.forEach(group => $('stage-lines').children[group[0]]?.setAttribute('data-stanza', ''));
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
  ['beat', 'Short pause'], ['hold', 'Long pause'], ['stress', 'Stress (underlined)']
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
  holdScreen();
  prompter.reset();
  renderRehearsal();
  $(rehearsalMode === 'teleprompter' ? 'scroll-toggle' : 'stage-reader').focus();
};
$('close-stage').onclick = () => $('stage').close();
$('stage').addEventListener('close', () => { prompter.reset(); resetPacing(); releaseScreen(); updateEditor(); });
// In scrolling mode, a pedal or Page key jumps to the next or previous stanza.
function jumpStanza(delta) {
  const reader = $('stage-reader');
  const marks = Array.from($('stage-lines').querySelectorAll('[data-stanza]'));
  if (!marks.length) return;
  const band = reader.getBoundingClientRect().top + parseFloat(getComputedStyle(reader.firstElementChild).paddingTop);
  const offsets = marks.map(line => reader.scrollTop + line.getBoundingClientRect().top - band);
  const here = reader.scrollTop + 2;
  const target = delta > 0 ? offsets.find(y => y > here) : offsets.filter(y => y < here - 4).pop();
  if (target !== undefined) prompter.jumpTo(target);
  else if (delta < 0) prompter.jumpTo(0);
}
$('prev').onclick = () => moveStanza(-1);
$('next').onclick = () => moveStanza(1);
const pedalKeys = { PageDown: 1, PageUp: -1 };
$('stage').onkeydown = event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  // Foot pedals send Page keys; honour them wherever focus is, except in text fields.
  if (event.key in pedalKeys && !event.target.closest('input,select,textarea')) {
    event.preventDefault();
    if (rehearsalMode === 'manual') moveStanza(pedalKeys[event.key]);
    else jumpStanza(pedalKeys[event.key]);
    return;
  }
  if (event.target.closest('button,input,select,summary,textarea,a,[contenteditable=true]')) return;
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
  say('Exporting all pieces.');
};
$('backup-piece').onclick = () => {
  const name = title().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'airmark';
  download(piece, name + '.airmark.json');
  say('Exporting this piece.');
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
      if (!window.confirm('Replace every piece in this browser with the ' + loaded.pieces.length + ' in this backup? Cancel if you want to export your current pieces first.')) return;
      swap(loaded, { replaceStored: true });
      say('Backup restored.');
    } else {
      const loaded = parseBackup(record);
      if (library.pieces.length >= MAX_PIECES) {
        say('You have ' + MAX_PIECES + ' pieces, the most AirMark holds. Delete one to import this piece.');
        return;
      }
      swap(addPiece(library, makeId(), loaded));
      say('Imported ' + (loaded.title || 'an untitled piece') + '.');
    }
    closeLibrary();
    updateEditor();
    $('piece-title').focus();
  } catch { say('That file isn’t an AirMark backup, or it’s damaged. Nothing was changed.'); }
};
window.addEventListener('storage', event => {
  if (event.key !== libraryKey && event.key !== null) return;
  storageConflict = true;
  $('save-status').textContent = 'Saving paused. Export to keep these edits.';
  say('AirMark changed in another tab. Reload to get those changes, or export first to keep the edits made here.');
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
      .map(([kind, label]) => kind === 'stress' ? 'underlined: stress' : CUES[kind].glyph + '  ' + label.toLowerCase())
      .join(';   ');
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
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
