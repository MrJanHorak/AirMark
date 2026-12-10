import { CUES, LIMIT, MAX_LINES, hasWord, keyFor, parseBackup, revise, sample, stanzaGroups, tokens, toggleCue, validText } from './model.mjs';

const $ = id => document.getElementById(id);
const STORE = 'airmark.working-piece.v1';
let piece = sample;
let currentCue = 'breath';
let storageAvailable = true;
let openingNotice = '';
let mode = 'edit';
let stanza = 0;
const past = [];
const future = [];
const selectors = new Map();

try {
  const saved = localStorage.getItem(STORE);
  if (saved !== null) {
    try { piece = parseBackup(JSON.parse(saved)); }
    catch { openingNotice = 'The saved piece could not be opened. You can restore a backup.'; }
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
function persist() {
  try {
    localStorage.setItem(STORE, JSON.stringify(piece));
    storageAvailable = true;
  } catch { storageAvailable = false; }
}
function remember(next) {
  past.push(piece);
  if (past.length > 35) past.shift();
  piece = next;
  future.length = 0;
  persist();
}

for (const [kind, { label, glyph, hint }] of Object.entries(CUES)) {
  const button = el('button', 'cue-button');
  button.type = 'button';
  button.dataset.cue = kind;
  const icon = el('span', '', glyph);
  icon.setAttribute('aria-hidden', 'true');
  const copy = el('span');
  copy.append(el('strong', '', label), el('small', '', hint));
  button.append(icon, copy);
  button.onclick = () => { currentCue = kind; updatePalette(); };
  $('palette').append(button);
}
function updatePalette() {
  for (const button of $('palette').children) {
    button.setAttribute('aria-pressed', String(button.dataset.cue === currentCue));
  }
}
function cueSet() {
  return new Set(piece.marks.map(m => keyFor(m.line, m.word, m.kind)));
}
function renderLines(target, indices, view, kindSet = cueSet()) {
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
      const has = kind => showCues && kindSet.has(keyFor(i, index, kind));
      const b = el(edit ? 'button' : 'span', edit ? 'word' : '', token);
      const stress = has('stress');
      if (stress) b.classList.add('stressed');
      const after = ['breath', 'beat', 'hold'].filter(has);
      if (edit) {
        b.type = 'button';
        b.tabIndex = index === 0 ? 0 : -1;
        b.setAttribute('aria-label', [token, ...(stress ? ['stressed'] : []), ...after.map(c => CUES[c].label)].join(', '));
        for (const kind of after) {
          const cue = el('span', 'cue-mark', CUES[kind].glyph);
          cue.setAttribute('aria-hidden', 'true');
          b.append(cue);
        }
        b.onclick = () => {
          const kind = currentCue;
          const wasSet = has(kind);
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
        for (const kind of after) {
          const mark = el('span', 'cue-mark', CUES[kind].glyph);
          if (view === 'stage') mark.setAttribute('aria-label', CUES[kind].label);
          b.append(mark);
        }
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
  $('save-status').textContent = storageAvailable ? 'On this browser' : 'Not saved · back up to keep';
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
  mode = which;
  const editing = which === 'edit';
  $('edit-heading').textContent = editing ? 'Edit words' : 'New piece';
  $('draft-title').value = editing ? piece.title : '';
  $('draft-text').value = editing ? piece.text : '';
  $('edit-note').textContent = editing
    ? 'Changed lines or repeated lines whose cues can’t be safely placed may lose their marks. You can undo the edit.'
    : 'This replaces the open piece. Back up the current one first if you want to keep it.';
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
  remember(result.piece);
  $('edit-dialog').close();
  updateEditor();
  say(result.removed ? result.removed + (result.removed === 1 ? ' cue was' : ' cues were') +
    ' cleared on lines that could not be matched safely. Re-mark them or undo the edit.' : 'Score ready.');
};
function renderStanza() {
  const groups = stanzaGroups(piece.text);
  $('stage-title').textContent = title();
  $('stage-count').textContent = 'STANZA ' + (stanza + 1) + ' / ' + groups.length;
  renderLines($('stage-lines'), groups[stanza] ?? [], 'stage');
  $('prev').disabled = stanza === 0;
  $('next').disabled = stanza >= groups.length - 1;
  $('stage').scrollTop = 0;
}
function moveStanza(delta) {
  const next = stanza + delta;
  if (next < 0 || next >= stanzaGroups(piece.text).length) return;
  const active = document.activeElement;
  stanza = next;
  renderStanza();
  if (active?.disabled) $(active.id === 'next' ? 'prev' : 'next').focus();
}
$('rehearse').onclick = () => {
  stanza = 0;
  renderStanza();
  $('stage').showModal();
  $('close-stage').focus();
};
$('close-stage').onclick = () => $('stage').close();
$('prev').onclick = () => moveStanza(-1);
$('next').onclick = () => moveStanza(1);
$('stage').onkeydown = event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault(); moveStanza(event.key === 'ArrowLeft' ? -1 : 1);
  }
};

$('backup').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(piece, null, 2)], { type: 'application/json' }));
  const link = el('a');
  link.href = url;
  link.download = (title().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'airmark') + '.airmark.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  say('Backup download started.');
};
$('restore').onclick = () => $('backup-input').click();
$('backup-input').onchange = async event => {
  const input = event.target;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error('Too large');
    const loaded = parseBackup(JSON.parse(await file.text()));
    remember(loaded);
    updateEditor();
    say('Backup restored. Undo brings back the previous piece.');
  } catch { say('Could not restore that AirMark backup. Your current piece is unchanged.'); }
};
function printPiece(marked) {
  $('print-dialog').close();
  const heading = el('h1', '', title());
  const paper = $('paper-copy');
  paper.replaceChildren(heading);
  if (marked) paper.append(el('p', 'print-key', '/ breath   · beat   ‖ hold   · underlined word: stress'));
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
