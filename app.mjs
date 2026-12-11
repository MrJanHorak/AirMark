import { BREATH_KINDS, CUES, LIMIT, MAX_LINES, estimateSeconds, formatDuration, parseBackup, revise, setCueNote, stanzaGroups, toggleCue, validText } from './model.mjs';
import { activePiece, addPiece, backupDue, backupKey, initialLibrary, libraryKey, noteChange, noteExport, readBackupState, LIBRARY_TAG, MAX_FILE_BYTES, MAX_PIECES, movePiece, openPiece, parseLibrary, readLibrary, removePiece, replaceActive } from './library.mjs';
import { mountAppearance } from './appearance.mjs';
import { $, el } from './dom.mjs';
import { lineIndices, renderLines } from './render.mjs';
import { mountStage } from './stage.mjs';
import { mountPrint } from './print.mjs';

let library = initialLibrary();
let piece = activePiece(library);
let currentCue = 'breath';
let selectedBreath = 'breath';
let noteMode = false;
let noteTarget = null;
let storageAvailable = true;
let storageConflict = false;
let lastStored = null;
let openingNotice = '';
let mode = 'edit';
const past = [];
const future = [];
const selectors = new Map();
mountAppearance();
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

// A notice can carry one follow-up action, such as Undo; the next notice replaces it.
function say(message, action) {
  $('notice').textContent = message;
  const button = $('notice-action');
  button.hidden = !action;
  if (!action) return;
  button.textContent = action.label;
  button.onclick = () => { button.hidden = true; action.run(); };
}
let backupState = readBackupState(null);
try { backupState = readBackupState(localStorage.getItem(backupKey)); } catch {}
function saveBackupState(next) {
  backupState = next;
  try { localStorage.setItem(backupKey, JSON.stringify(next)); } catch {}
  showBackupNudge();
}
function showBackupNudge() {
  const days = backupDue(backupState, Date.now());
  $('backup-nudge').hidden = days === null || !storageAvailable;
  if (days !== null) $('backup-nudge-text').textContent = backupState.lastExport
    ? 'Your pieces were last exported ' + days + ' days ago, and you’ve changed them since.'
    : 'You’ve been writing here for ' + days + ' days without a backup. Browsers can clear saved pieces.';
}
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
    // Ask once for storage the browser won't clear on its own; it may say no.
    if (!backupState.firstChange) navigator.storage?.persist?.().catch(() => {});
    saveBackupState(noteChange(backupState, Date.now()));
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
        move.onclick = () => { library = movePiece(library, entry.id, delta); persist(); renderLibrary(); say(''); };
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
function chooseWord(line, word, token, marks) {
  if (noteMode) { openCueNote(line, word, token, marks); return; }
  const kind = currentCue;
  const wasSet = marks.some(mark => mark.kind === kind);
  remember(toggleCue(piece, line, word, kind));
  updateEditor([line, word]);
  say(CUES[kind].label + (wasSet ? ' removed.' : ' added.'));
}
function updateEditor(focus) {
  $('piece-title').textContent = title();
  const groups = stanzaGroups(piece.text).length;
  $('piece-meta').textContent = groups + (groups === 1 ? ' stanza, ' : ' stanzas, ') +
    cueCount() + (cueCount() === 1 ? ' mark' : ' marks') + ', about ' +
    formatDuration(estimateSeconds(piece, stage.wpm)) + ' spoken at ' + stage.wpm + ' words a minute';
  $('save-status').textContent = storageConflict ? 'Saving paused. Export to keep these edits.'
    : storageAvailable ? 'Saved in this browser' : 'Not saved. Export to keep these edits.';
  renderLibrary();
  selectors.clear();
  renderLines($('score'), piece, lineIndices(piece), 'editor', {
    onWord: chooseWord,
    register: (line, word, button, siblings) => selectors.set(line + ':' + word, [button, siblings])
  });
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
  const before = library;
  swap(removePiece(library, library.activeId));
  const after = library;
  $('edit-dialog').close();
  updateEditor();
  $('piece-title').focus();
  say('Deleted ' + name + '.', {
    label: 'Undo',
    run() {
      // Only undo if nothing else changed since; otherwise the restore would drop that work.
      if (library !== after) { say('Something changed after the delete, so it can’t be undone now.'); return; }
      swap(before);
      updateEditor();
      $('piece-title').focus();
      say(name + ' is back.');
    }
  });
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
function exportAll() {
  download(library, 'AirMark-library.airmark.json');
  saveBackupState(noteExport(backupState, Date.now()));
  say('Exporting all pieces.');
}
$('backup').onclick = exportAll;
$('backup-now').onclick = exportAll;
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

const stage = mountStage({ getPiece: () => piece, onClose: () => updateEditor() });
mountPrint(() => piece);
updateEditor();
showBackupNudge();
if (openingNotice) say(openingNotice);
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
