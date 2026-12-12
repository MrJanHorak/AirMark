import { BREATH_KINDS, CUES, LIMIT, MAX_LINES, addRun, deliveryRuns, overallWpm, plannedSeconds, removeRun, typicalSeconds, addDelivery, currentDelivery, deliveryNames, estimateSeconds, extractTypedMarks, formatDuration, mergeMarks, openDelivery, parseBackup, parseLimit, removeDelivery, renameDelivery, revise, setCueNote, setStressPart, stanzaGroups, toggleCue, validText, withLimit } from './model.mjs';
import { activePiece, addPiece, addSharedSet, backupDue, composeSet, removeSet, saveSet, setSeconds, backupKey, initialLibrary, libraryKey, noteChange, noteExport, readBackupState, LIBRARY_TAG, MAX_FILE_BYTES, MAX_PIECES, movePiece, openPiece, parseLibrary, readLibrary, removePiece, replaceActive } from './library.mjs';
import { mountAppearance } from './appearance.mjs';
import { $, el } from './dom.mjs';
import { lineIndices, renderLines } from './render.mjs';
import { mountStage } from './stage.mjs';
import { mountPrint, printRunningOrder } from './print.mjs';
import { decodePiece, decodeSet, encodePiece, encodeSet, SET_PREFIX, SHARE_PREFIX, shareCodeFrom } from './share.mjs';
import { poemFromFile } from './import.mjs';

let library = initialLibrary();
let piece = activePiece(library);
let currentCue = 'breath';
let selectedBreath = 'breath';
let stressMode = 'word';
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
for (const kind of ['beat', 'hold']) {
  palette.append(toolButton(kind, () => {
    currentCue = kind;
    noteMode = false;
    updatePalette();
  }));
}
// Stress has two ways to place it: on the whole word, or on letters you choose.
const stressGroup = el('div', 'breath-group');
const stressButton = toolButton('stress', () => { currentCue = 'stress'; noteMode = false; updatePalette(); });
const stressTypes = el('details', 'breath-types');
const stressSummary = el('summary', '', '▾');
stressSummary.setAttribute('aria-label', 'Choose how to stress');
const stressChoices = el('div', 'breath-choices');
for (const [value, label, hint] of [['word', 'Whole word', 'tap to add or remove'], ['part', 'Part of a word', 'choose the letters']]) {
  const button = el('button', 'breath-option');
  button.type = 'button';
  button.dataset.stressMode = value;
  button.append(el('span', 'choice-mark', value === 'word' ? 'ab' : 'a·b'), el('span', '', label));
  button.title = hint;
  button.onclick = () => {
    stressMode = value;
    currentCue = 'stress';
    noteMode = false;
    stressTypes.open = false;
    updatePalette();
    stressButton.focus();
  };
  stressChoices.append(button);
}
stressTypes.append(stressSummary, stressChoices);
stressGroup.append(stressButton, stressTypes);
palette.append(stressGroup);
stressTypes.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.preventDefault(); stressTypes.open = false; stressSummary.focus();
});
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
  for (const option of stressChoices.children)
    option.setAttribute('aria-pressed', String(option.dataset.stressMode === stressMode));
  stressButton.querySelector('strong').textContent = stressMode === 'part' ? 'Stress part' : 'Stress';
  $('cue-note-mode').setAttribute('aria-pressed', String(noteMode));
  $('cue-hint').textContent = noteMode
    ? 'Tap a marked word to write or change its note.'
    : currentCue === 'stress' && stressMode === 'part' ? 'Tap a word, then choose which letters to stress.'
    : 'Pick a mark, then tap a word, or a line number for the start of the line. Arrow keys move along a line; Enter places the mark.';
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
  if (!stressTypes.contains(event.target)) stressTypes.open = false;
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
  if (word === -1 && kind === 'stress') {
    say('Stress goes on a word. Pick a pause or breath to mark the start of a line.');
    return;
  }
  if (kind === 'stress' && stressMode === 'part') { openStress(line, word, token); return; }
  const wasSet = marks.some(mark => mark.kind === kind);
  remember(toggleCue(piece, line, word, kind));
  updateEditor([line, word]);
  say(CUES[kind].label + (wasSet ? ' removed.' : ' added.'));
}
// Choosing letters to stress: first tap starts the range, second tap ends it.
let stressTarget = null;
function openStress(line, word, token) {
  const existing = piece.marks.find(m => m.line === line && m.word === word && m.kind === 'stress');
  const range = existing ? [...(existing.part ?? [0, token.length])] : null;
  stressTarget = { line, word, token, existing, range, anchor: null };
  $('stress-remove').hidden = !existing;
  paintStress();
  $('stress-dialog').showModal();
  $('stress-letters').querySelector('button')?.focus();
}
function paintStress() {
  const { token, range } = stressTarget;
  const box = $('stress-letters');
  const focused = document.activeElement?.dataset?.at;
  let at = 0;
  box.replaceChildren(...Array.from(token, char => {
    const from = at;
    at += char.length;
    const button = el('button', 'letter', char);
    button.type = 'button';
    button.dataset.at = from;
    button.disabled = !/[\p{L}\p{N}]/u.test(char); // punctuation can't carry stress
    const on = range && from >= range[0] && from < range[1];
    button.setAttribute('aria-pressed', String(Boolean(on)));
    button.setAttribute('aria-label', char + (on ? ', stressed' : ''));
    button.onclick = () => {
      const t = stressTarget;
      if (t.anchor === null) { t.anchor = from; t.range = [from, from + char.length]; }
      else {
        const start = Math.min(t.anchor, from);
        const endChar = Math.max(t.anchor, from);
        t.range = [start, endChar + Array.from(token.slice(endChar))[0].length];
        t.anchor = null;
      }
      paintStress();
    };
    return button;
  }));
  if (focused !== undefined) box.querySelector(`[data-at="${focused}"]`)?.focus();
}
function saveStress(part) {
  const { line, word, token, existing } = stressTarget;
  let next = existing ? piece : toggleCue(piece, line, word, 'stress');
  const whole = !part || (part[0] === 0 && part[1] === token.length);
  next = setStressPart(next, line, word, whole ? null : part);
  remember(next);
  $('stress-dialog').close();
  updateEditor([line, word]);
  say(whole ? 'Stress on the whole word.' : 'Stress on “' + token.slice(part[0], part[1]) + '”.');
}
$('stress-form').onsubmit = event => {
  event.preventDefault();
  if (!stressTarget.range) { say('Tap the letters to stress first.'); return; }
  saveStress(stressTarget.range);
};
$('stress-whole').onclick = () => saveStress(null);
$('stress-remove').onclick = () => {
  const { line, word } = stressTarget;
  remember(toggleCue(piece, line, word, 'stress'));
  $('stress-dialog').close();
  updateEditor([line, word]);
  say('Stress removed.');
};

// Run history: timed read-throughs saved from rehearsal, newest first.
function renderRuns() {
  const runs = deliveryRuns(piece);
  $('runs').hidden = !runs.length;
  if (!runs.length) return;
  const usual = typicalSeconds(piece);
  $('runs-summary').textContent = runs.length + (runs.length === 1 ? ' saved run' : ' saved runs') +
    (piece.deliveries ? ' of this delivery' : '') + ', usually ' + formatDuration(usual);
  const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('run-list').replaceChildren(...runs.slice().reverse().map(run => {
    const item = el('li');
    const time = el('span', 'run-time', formatDuration(run.seconds));
    const over = piece.limit && run.seconds > piece.limit;
    if (over) time.classList.add('is-over');
    const drop = el('button', 'move', '✕');
    drop.type = 'button';
    drop.setAttribute('aria-label', 'Remove the ' + formatDuration(run.seconds) + ' run from ' + when.format(run.at));
    drop.onclick = () => { remember(removeRun(piece, run.at)); updateEditor(); say('Run removed. Undo brings it back.'); };
    item.append(time, el('span', 'run-when', when.format(run.at) + (over ? ', over the limit' : '')), drop);
    return item;
  }));
}

// Deliveries: other sets of marks for the same words.
let deliveryAction = 'new';
function renderDeliveries() {
  const bar = $('delivery-bar');
  const names = deliveryNames(piece);
  const add = el('button', 'text-button', names.length > 1 ? 'New delivery' : 'Try another delivery');
  add.type = 'button';
  add.onclick = () => openDeliveryDialog('new');
  if (names.length === 1) { bar.replaceChildren(add); return; }
  const label = el('label', 'delivery-pick', 'Delivery ');
  const select = el('select');
  select.id = 'delivery-select';
  names.forEach((name, i) => { const option = el('option', '', name); option.value = i; select.append(option); });
  select.value = currentDelivery(piece);
  select.onchange = () => {
    remember(openDelivery(piece, Number(select.value)));
    updateEditor();
    $('delivery-select').focus();
    say('Showing the “' + names[select.value] + '” marks.');
  };
  label.append(select);
  const rename = el('button', 'text-button', 'Rename');
  rename.type = 'button';
  rename.onclick = () => openDeliveryDialog('rename');
  const drop = el('button', 'text-button danger', 'Remove');
  drop.type = 'button';
  drop.onclick = () => {
    const name = names[currentDelivery(piece)];
    remember(removeDelivery(piece));
    updateEditor();
    say('Removed the “' + name + '” delivery. Undo brings it back.');
  };
  bar.replaceChildren(label, add, rename, drop);
}
function openDeliveryDialog(action) {
  deliveryAction = action;
  const renaming = action === 'rename';
  $('delivery-heading').textContent = renaming ? 'Rename delivery' : 'New delivery';
  $('delivery-note').hidden = renaming;
  $('delivery-start').hidden = renaming;
  $('delivery-name').value = renaming ? deliveryNames(piece)[currentDelivery(piece)] : '';
  $('delivery-error').textContent = '';
  $('delivery-dialog').showModal();
  $('delivery-name').focus();
}
$('cancel-delivery').onclick = () => $('delivery-dialog').close();
$('delivery-form').onsubmit = event => {
  event.preventDefault();
  const name = $('delivery-name').value;
  try {
    const copy = new FormData($('delivery-form')).get('delivery-start') !== 'blank';
    remember(deliveryAction === 'rename' ? renameDelivery(piece, name) : addDelivery(piece, name, copy));
  } catch {
    $('delivery-error').textContent = 'Use a name this piece doesn’t already have (up to 12 deliveries).';
    return;
  }
  $('delivery-dialog').close();
  updateEditor();
  say(deliveryAction === 'rename' ? 'Delivery renamed.' : 'Now marking the “' + name.trim() + '” delivery.');
};

function describePiece() {
  const groups = stanzaGroups(piece.text).length;
  const usual = typicalSeconds(piece);
  const seconds = plannedSeconds(piece, stage.wpm);
  let text = groups + (groups === 1 ? ' stanza, ' : ' stanzas, ') +
    cueCount() + (cueCount() === 1 ? ' mark' : ' marks') + ', ' + (usual
      ? 'usually ' + formatDuration(usual) + ' in your runs'
      : 'about ' + formatDuration(seconds) + ' spoken at ' + stage.wpm + ' words a minute');
  if (piece.limit) {
    const over = seconds - piece.limit;
    text += over > 0 ? ', over the ' + formatDuration(piece.limit) + ' limit by ' + formatDuration(over)
      : ', within the ' + formatDuration(piece.limit) + ' limit';
  }
  $('piece-meta').textContent = text;
  $('piece-meta').classList.toggle('is-over', Boolean(piece.limit && seconds > piece.limit));
}
function updateEditor(focus) {
  $('piece-title').textContent = title();
  describePiece();
  renderDeliveries();
  renderRuns();
  $('save-status').textContent = storageConflict ? 'Saving paused. Export to keep these edits.'
    : storageAvailable ? 'Saved in this browser' : 'Not saved. Export to keep these edits.';
  renderLibrary();
  selectors.clear();
  renderLines($('score'), piece, lineIndices(piece), 'editor', {
    onWord: chooseWord,
    register: (line, word, button, siblings) => selectors.set(line + ':' + word, [button, siblings])
  });
  renderSets();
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
  $('draft-limit').value = editing && piece.limit ? formatDuration(piece.limit) : '';
  $('typed-marks-on').checked = true;
  showTypedMarks();
  $('edit-note').textContent = editing
    ? 'Marks stay on words you don’t change. A line you rewrite loses its marks; Undo brings them back.'
    : 'Paste or type the words. Line breaks and stanza gaps are kept as you write them.';
  $('edit-error').textContent = '';
  $('edit-dialog').showModal();
  $(editing ? 'draft-text' : 'draft-title').focus();
}
// Offer to turn typed notation (/, //, ʼ, *word*) into marks when the words contain any.
function showTypedMarks() {
  const count = extractTypedMarks($('draft-text').value.replace(/\r\n?/g, '\n')).marks.length;
  $('typed-marks').hidden = count === 0;
  $('typed-marks-text').textContent = 'Turn ' + count + (count === 1 ? ' typed mark' : ' typed marks') +
    ' (/, //, ʼ, *stress*) into marks';
}
$('draft-text').addEventListener('input', showTypedMarks);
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
  const raw = $('draft-text').value.replace(/\r\n?/g, '\n');
  const newTitle = $('draft-title').value.trim();
  const limit = parseLimit($('draft-limit').value);
  if (limit === undefined) {
    $('edit-error').textContent = 'Write the time limit as minutes and seconds, like 3:00, between 0:05 and 120:00.';
    $('draft-limit').focus();
    return;
  }
  const typed = $('typed-marks').hidden || !$('typed-marks-on').checked ? { text: raw, marks: [] } : extractTypedMarks(raw);
  const text = typed.text;
  if (!validText(text)) {
    $('edit-error').textContent = 'Enter some words, up to ' + LIMIT.toLocaleString() + ' characters and ' + MAX_LINES + ' lines.';
    return;
  }
  const editing = mode === 'edit';
  const result = editing ? revise(piece, newTitle, text) :
    { piece: { version: 1, title: newTitle, text, marks: [] }, removed: 0 };
  let next = withLimit(result.piece, limit);
  if (typed.marks.length) next = parseBackup({ ...next, marks: mergeMarks(next.marks, typed.marks) });
  if (editing) remember(next);
  else swap(addPiece(library, makeId(), next));
  $('edit-dialog').close();
  closeLibrary();
  updateEditor();
  if (!editing) $('piece-title').focus();
  const placed = typed.marks.length ? ' ' + typed.marks.length + (typed.marks.length === 1 ? ' typed mark' : ' typed marks') + ' placed.' : '';
  say((result.removed ? result.removed + (result.removed === 1 ? ' mark was' : ' marks were') +
    ' removed from words you changed. Undo brings them back.' : editing ? 'Saved.' : 'New piece ready to mark.') + placed);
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
  const files = Array.from(input.files);
  input.value = '';
  if (!files.length) return;
  const poems = files.filter(file => !/\.json$/i.test(file.name));
  if (poems.length) { await importPoems(poems); if (poems.length === files.length) return; }
  const file = files.find(file => /\.json$/i.test(file.name));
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
// Poems from .txt, .md and .docx files: one new piece per file.
async function importPoems(files) {
  const added = [], failed = [];
  let next = library;
  for (const file of files) {
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('It’s too large.');
      if (next.pieces.length >= MAX_PIECES) throw new Error('AirMark already holds ' + MAX_PIECES + ' pieces.');
      const poem = await poemFromFile(file.name, new Uint8Array(await file.arrayBuffer()));
      next = addPiece(next, makeId(), poem);
      added.push(poem);
    } catch (error) { failed.push(file.name + ': ' + error.message); }
  }
  if (added.length) { swap(next); closeLibrary(); updateEditor(); $('piece-title').focus(); }
  const typed = added.filter(poem => /(^|\s)(\/{1,2}|[ʼ'’✓])(?=\s|$)|\*[^*\s]+\*|_[^_\s]+_/mu.test(poem.text)).length;
  say((added.length ? 'Imported ' + (added.length === 1 ? (added[0].title || 'a piece') : added.length + ' pieces') + '.' : '') +
    (typed ? ' Open Edit words to turn typed marks into marks.' : '') +
    (failed.length ? ' Couldn’t import ' + failed.join('; ') : ''));
}
window.addEventListener('storage', event => {
  if (event.key !== libraryKey && event.key !== null) return;
  storageConflict = true;
  $('save-status').textContent = 'Saving paused. Export to keep these edits.';
  say('AirMark changed in another tab. Reload to get those changes, or export first to keep the edits made here.');
});

// Setlists: an ordered run of pieces, rehearsed back to back with a total time.
let setDraft = null;
function makeSetId() { return 'set-' + makeId().slice('piece-'.length); }
function setSummary(set) {
  const count = set.pieceIds.length;
  const total = setSeconds(library, set.id, stage.wpm);
  return count + (count === 1 ? ' piece' : ' pieces') + (count ? ', about ' + formatDuration(total) : '') +
    (set.limit ? ' of ' + formatDuration(set.limit) : '');
}
function renderSets() {
  const list = $('set-index');
  const sets = library.sets ?? [];
  list.replaceChildren(...sets.map(set => {
    const item = el('li', 'set-item');
    const name = el('button', 'piece-link', set.name);
    name.type = 'button';
    name.setAttribute('aria-label', 'Edit set ' + set.name);
    name.onclick = () => openSetDialog(set);
    const meta = el('span', 'set-meta', setSummary(set));
    if (set.limit && setSeconds(library, set.id, stage.wpm) > set.limit) meta.classList.add('is-over');
    const run = el('button', 'text-button', 'Rehearse');
    run.type = 'button';
    run.disabled = !set.pieceIds.length;
    run.setAttribute('aria-label', 'Rehearse set ' + set.name);
    run.onclick = () => {
      const composed = composeSet(library, set.id);
      closeLibrary();
      stage.open({ piece: composed.piece, headings: composed.headings, limit: set.limit ?? null });
    };
    item.append(name, meta, run);
    return item;
  }));
}
function openSetDialog(set) {
  setDraft = set ? { id: set.id, pieceIds: [...set.pieceIds] } : { id: null, pieceIds: [] };
  $('set-heading').textContent = set ? 'Edit set' : 'New set';
  $('set-name').value = set?.name ?? '';
  $('set-limit').value = set?.limit ? formatDuration(set.limit) : '';
  $('set-delete').hidden = !set;
  $('set-error').textContent = '';
  paintSetDraft();
  $('set-dialog').showModal();
  $('set-name').focus();
}
function paintSetDraft(focusAt) {
  const titleOf = id => library.pieces.find(entry => entry.id === id)?.piece.title || 'Untitled';
  const ids = setDraft.pieceIds;
  $('set-pieces').replaceChildren(...ids.map((id, index) => {
    const item = el('li');
    item.append(el('span', 'set-piece-name', titleOf(id)));
    for (const [glyph, label, delta] of [['↑', 'Move up', -1], ['↓', 'Move down', 1], ['✕', 'Take out', 0]]) {
      const button = el('button', 'move', glyph);
      button.type = 'button';
      button.dataset.at = index + ':' + delta;
      button.setAttribute('aria-label', label + ': ' + titleOf(id));
      button.disabled = (delta === -1 && index === 0) || (delta === 1 && index === ids.length - 1);
      button.onclick = () => {
        if (delta) { const [moved] = ids.splice(index, 1); ids.splice(index + delta, 0, moved); paintSetDraft((index + delta) + ':' + delta); }
        else { ids.splice(index, 1); paintSetDraft(); $('set-add').focus(); }
      };
      item.append(button);
    }
    return item;
  }));
  if (!ids.length) $('set-pieces').append(el('li', 'set-empty', 'No pieces yet. Add them below.'));
  const add = $('set-add');
  const first = el('option', '', 'Choose a piece…');
  first.value = '';
  add.replaceChildren(first, ...library.pieces.filter(entry => !ids.includes(entry.id)).map(entry => {
    const option = el('option', '', entry.piece.title || 'Untitled');
    option.value = entry.id;
    return option;
  }));
  const seconds = ids.reduce((n, id) => n + plannedSeconds(library.pieces.find(entry => entry.id === id).piece, stage.wpm), 0);
  const limit = parseLimit($('set-limit').value);
  $('set-total').textContent = ids.length ? 'About ' + formatDuration(seconds) + ' in all' +
    (limit ? (seconds > limit ? ', over the ' + formatDuration(limit) + ' limit by ' + formatDuration(seconds - limit) : ', within the ' + formatDuration(limit) + ' limit') : '') +
    '. Pieces you have timed count at their usual length; the rest at ' + stage.wpm + ' words a minute.' : '';
  $('set-total').classList.toggle('is-over', Boolean(limit && seconds > limit));
  $('set-share').disabled = $('set-print').disabled = !ids.length;
  if (focusAt) $('set-pieces').querySelector(`[data-at="${focusAt}"]:not(:disabled)`)?.focus();
}
$('set-add').onchange = event => {
  if (!event.target.value) return;
  setDraft.pieceIds.push(event.target.value);
  paintSetDraft();
  $('set-add').focus();
};
$('set-limit').addEventListener('input', () => paintSetDraft());
$('new-set').onclick = () => openSetDialog(null);
const draftPieces = () => setDraft.pieceIds.map(id => library.pieces.find(entry => entry.id === id).piece);
$('set-share').onclick = async () => {
  const limit = parseLimit($('set-limit').value) || null;
  const code = await encodeSet($('set-name').value.trim() || 'Untitled set', draftPieces(), limit);
  $('set-dialog').close();
  openShare(location.origin + location.pathname + '#' + SET_PREFIX + code, 'Share this set',
    'Every piece in the set is packed into the link, with its marks but not your practice runs. Whoever opens it can add copies of the pieces and the set.');
};
$('set-print').onclick = () => {
  const limit = parseLimit($('set-limit').value) || null;
  $('set-dialog').close();
  printRunningOrder($('set-name').value.trim() || 'Untitled set', draftPieces().map(p => ({
    title: p.title || 'Untitled piece',
    first: p.text.split('\n').find(line => /\S/u.test(line))?.trim() ?? '',
    seconds: plannedSeconds(p, stage.wpm),
    timed: typicalSeconds(p) !== null
  })), limit);
};
$('cancel-set').onclick = () => $('set-dialog').close();
$('set-form').onsubmit = event => {
  event.preventDefault();
  const name = $('set-name').value;
  if (!name.trim()) { $('set-error').textContent = 'Give the set a name.'; return; }
  const limit = parseLimit($('set-limit').value);
  if (limit === undefined) { $('set-error').textContent = 'Write the time limit like 10:00, or leave it empty.'; $('set-limit').focus(); return; }
  try { swapLibrary(saveSet(library, setDraft.id ?? makeSetId(), name, setDraft.pieceIds, limit)); }
  catch { $('set-error').textContent = 'AirMark holds up to 50 sets.'; return; }
  $('set-dialog').close();
  updateEditor();
  say('Set saved.');
};
$('set-delete').onclick = () => {
  const before = library;
  swapLibrary(removeSet(library, setDraft.id));
  const after = library;
  $('set-dialog').close();
  updateEditor();
  say('Set deleted.', { label: 'Undo', run() {
    if (library !== after) { say('Something changed after the delete, so it can’t be undone now.'); return; }
    swapLibrary(before); updateEditor(); say('Set restored.');
  } });
};
// Sets change the library, not the open piece, so the piece's undo history stays.
function swapLibrary(next) {
  library = next;
  persist();
}

// Share links: the piece rides inside the link, after the #.
function openShare(link, heading, note) {
  $('share-heading').textContent = heading;
  $('share-note').textContent = note;
  $('share-link').value = link;
  $('share-status').textContent = link.length > 6000 ? 'This link is long. Some apps may cut it off; Copy link is the safest way to send it.' : '';
  $('share-native').hidden = !navigator.share;
  $('share-dialog').showModal();
  $('share-copy').focus();
}
$('share').onclick = async () => {
  try {
    openShare(location.origin + location.pathname + '#' + SHARE_PREFIX + await encodePiece(piece), 'Share this piece',
      'The piece is packed into the link itself, with its marks but not your practice runs, so it is never uploaded. Whoever opens the link can add a copy to their own pieces. Later changes you make won’t reach their copy.');
  } catch { say('This browser can’t make share links. Export the piece instead.'); }
};
$('cancel-share').onclick = () => $('share-dialog').close();
$('share-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('share-link').value); $('share-status').textContent = 'Link copied.'; }
  catch { $('share-link').select(); $('share-status').textContent = 'Select the link and copy it.'; }
};
$('share-native').onclick = () => {
  navigator.share({ title: title(), url: $('share-link').value }).catch(() => {});
};
let incoming = null;
function clearHash() { history.replaceState(null, '', location.pathname + location.search); }
async function receiveShared() {
  const shared = shareCodeFrom(location.hash);
  if (!shared) return;
  try { incoming = shared.type === 'set' ? { set: await decodeSet(shared.code) } : await decodePiece(shared.code); }
  catch { clearHash(); say('That share link is incomplete or damaged. Ask for it again.'); return; }
  if (incoming.set) {
    const { name, pieces } = incoming.set;
    $('incoming-heading').textContent = 'Add the set “' + name + '”?';
    $('incoming-summary').textContent = 'Someone shared a set of ' + pieces.length + (pieces.length === 1 ? ' piece' : ' pieces') +
      '. Adding it puts copies of the pieces and the set in your library; nothing is sent anywhere.';
    const list = el('ol', 'incoming-list');
    list.append(...pieces.map(p => el('li', '', p.title || 'Untitled piece')));
    $('incoming-preview').replaceChildren(list);
    $('incoming-dialog').showModal();
    $('incoming-add').focus();
    return;
  }
  const words = incoming.text.split('\n');
  $('incoming-heading').textContent = 'Add “' + (incoming.title || 'Untitled piece') + '”?';
  $('incoming-summary').textContent = 'Someone shared this piece with ' + incoming.marks.length +
    (incoming.marks.length === 1 ? ' mark' : ' marks') + '. Adding it puts a copy in your pieces; nothing is sent anywhere.';
  renderLines($('incoming-preview'), incoming, words.map((_, i) => i).slice(0, 12), 'marked');
  $('incoming-dialog').showModal();
  $('incoming-add').focus();
}
$('incoming-skip').onclick = () => { incoming = null; clearHash(); $('incoming-dialog').close(); };
$('incoming-add').onclick = () => {
  if (incoming?.set) {
    const { set } = incoming;
    try { swap(addSharedSet(library, makeId, makeSetId(), set)); }
    catch {
      $('incoming-summary').textContent = 'There isn’t room: AirMark holds ' + MAX_PIECES + ' pieces and 50 sets. Delete some, then open the link again.';
      return;
    }
    incoming = null;
    clearHash();
    $('incoming-dialog').close();
    updateEditor();
    $('piece-title').focus();
    say('Added the set ' + set.name + ' and its ' + set.pieces.length + (set.pieces.length === 1 ? ' piece.' : ' pieces.'));
    return;
  }
  if (library.pieces.length >= MAX_PIECES) {
    $('incoming-summary').textContent = 'You have ' + MAX_PIECES + ' pieces, the most AirMark holds. Delete one, then open the link again.';
    return;
  }
  swap(addPiece(library, makeId(), incoming));
  const name = incoming.title || 'an untitled piece';
  incoming = null;
  clearHash();
  $('incoming-dialog').close();
  updateEditor();
  $('piece-title').focus();
  say('Added ' + name + '.');
};
$('incoming-dialog').addEventListener('cancel', () => { incoming = null; clearHash(); });
window.addEventListener('hashchange', receiveShared);

const stage = mountStage({
  getPiece: () => piece,
  onClose: () => updateEditor(),
  getMyPace: () => overallWpm(library.pieces.map(entry => entry.piece))
});
// Rehearsing the open piece lets a timed run be saved to it.
stage.setRehearse(() => stage.open({
  piece, limit: piece.limit ?? null,
  onRun: seconds => { remember(addRun(piece, seconds, Date.now())); say('Run saved: ' + formatDuration(seconds) + '.'); }
}));
mountPrint(() => piece);
updateEditor();
showBackupNudge();
if (openingNotice) say(openingNotice);
receiveShared();
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
