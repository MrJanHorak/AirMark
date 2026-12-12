// Rehearsal: the poem on a dark screen, scrolling at a spoken pace or a stanza at a time.
import { CUES, stanzaGroups, wordCount } from './model.mjs';
import { $, el } from './dom.mjs';
import { LEGEND, MEMORY_LEVELS, lineIndices, renderLines } from './render.mjs';
import { mountPacing } from './pacing.mjs';
import { clampWpm, DEFAULT_WPM, mountPrompter } from './prompter.mjs';

export function mountStage({ getPiece, onClose, getMyPace = () => null }) {
  let wordsOnly = false;
  let rehearsalMode = 'teleprompter';
  let stanza = 0;
  // What is being rehearsed: one piece, or a setlist composed into one run with titles.
  let source = { piece: getPiece(), headings: null, limit: null, onRun: null };
  const resetPacing = mountPacing($('stage'), () => source.limit, () => source.onRun);
  const scrollLabels = { ready: 'Start', running: 'Pause', paused: 'Resume', finished: 'Again' };
  const scrollStates = { ready: 'Ready', running: 'Scrolling', paused: 'Paused', finished: 'End of poem' };
  // Pixels the reader must travel per spoken word on this screen at this text size.
  function pixelsPerWord() {
    const words = wordCount(source.piece.text);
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
    const raw = getMyPace();
    const mine = raw ? clampWpm(raw) : null; // the slider moves in steps of 5
    $('use-pace').hidden = !mine || mine === wpm;
    if (mine) $('use-pace').textContent = 'Use my pace (' + mine + ')';
  }
  $('use-pace').onclick = () => {
    setWpm(clampWpm(getMyPace()));
    try { localStorage.setItem(wpmKey, String(wpm)); } catch {}
    $('scroll-speed').focus();
  };
  setWpm(wpm);
  $('scroll-speed').oninput = event => {
    setWpm(event.target.value);
    try { localStorage.setItem(wpmKey, String(wpm)); } catch {}
  };
  $('scroll-toggle').onclick = () => prompter.toggle();
  $('scroll-reset').onclick = () => { prompter.reset(); $('scroll-toggle').focus(); };

  // Display preferences for rehearsal, kept per browser.
  const stagePrefsKey = 'airmark.stage.v1';
  let stagePrefs = { scale: 1, mirror: false, light: false, memory: 0 };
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
    stagePrefs.memory = Math.max(0, Math.min(MEMORY_LEVELS.length - 1, Math.round(Number(stagePrefs.memory) || 0)));
    $('memory-level').value = stagePrefs.memory;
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
  for (const [i, label] of MEMORY_LEVELS.entries()) {
    const option = el('option', '', label);
    option.value = i;
    $('memory-level').append(option);
  }
  $('memory-level').onchange = event => {
    stagePrefs.memory = Number(event.target.value);
    applyStagePrefs();
    renderRehearsal({ top: false });
  };
  // Tap a hidden word to see it; tap again to hide it.
  $('stage-lines').addEventListener('click', event => {
    const word = event.target.closest('.memory');
    if (!word) return;
    const shown = word.classList.toggle('is-revealed');
    word.textContent = shown ? word.dataset.word : word.dataset.hint;
  });
  applyStagePrefs(false);

  // Keep the screen awake while rehearsing, so a phone on a stand does not lock mid-poem.
  let wakeLock = null;
  async function holdScreen() {
    if (!('wakeLock' in navigator) || !$('stage').open || document.hidden) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch {}
  }
  function releaseScreen() { wakeLock?.release().catch(() => {}); wakeLock = null; }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && $('stage').open && !wakeLock) holdScreen(); });


  function renderRehearsal({ top = true } = {}) {
    const reader = $('stage-reader');
    const held = reader.scrollTop;
    const piece = source.piece;
    const groups = stanzaGroups(piece.text);
    const automatic = rehearsalMode === 'teleprompter';
    reader.dataset.mode = rehearsalMode;
    $('stage-title').textContent = piece.title || 'Untitled piece';
    $('stage-count').textContent = automatic ? '' : 'Stanza ' + (stanza + 1) + ' of ' + groups.length;
    renderLines($('stage-lines'), piece, automatic ? lineIndices(piece) : groups[stanza] ?? [], wordsOnly ? 'clean' : 'stage',
      { headings: source.headings, memory: wordsOnly ? 0 : stagePrefs.memory });
    // Stanza starts are the jump targets for pedals; a piece's title counts as its start.
    if (automatic) groups.forEach(group => {
      const lines = $('stage-lines');
      (lines.querySelector(`[data-heading-for="${group[0]}"]`) ?? lines.querySelector(`[data-line="${group[0]}"]`))
        ?.setAttribute('data-stanza', '');
    });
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
    if (next < 0 || next >= stanzaGroups(source.piece.text).length) return;
    const active = document.activeElement;
    stanza = next;
    renderRehearsal();
    if (active?.disabled) $(active.id === 'next' ? 'prev' : 'next').focus();
  }
  function legendGlyph(kind) {
    return kind === 'stress' ? el('span', 'legend-word', 'word') : el('span', 'legend-glyph', CUES[kind].glyph);
  }
  for (const [kind, label] of LEGEND) {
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
  function open(next) {
    source = { headings: null, limit: null, onRun: null, ...next };
    setWpm(wpm); // refresh "Use my pace", which can change after saving runs
    resetPacing(); // also shows this piece's time limit on the timer
    stanza = 0;
    wordsOnly = false;
    $('stage-key').open = false;
    rehearsalMode = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'manual' : 'teleprompter';
    $('stage').showModal();
    holdScreen();
    prompter.reset();
    renderRehearsal();
    $(rehearsalMode === 'teleprompter' ? 'scroll-toggle' : 'stage-reader').focus();
  }
  $('rehearse').onclick = () => onRehearse();
  let onRehearse = () => { const piece = getPiece(); open({ piece, limit: piece.limit ?? null }); };
  $('close-stage').onclick = () => $('stage').close();
  $('stage').addEventListener('close', () => { prompter.reset(); resetPacing(); releaseScreen(); onClose(); });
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
  // On the document, not the dialog: focus can fall back to the page body when the
  // focused control is hidden (switching modes), and a pedal must still work then.
  document.addEventListener('keydown', event => {
    if (!$('stage').open || event.altKey || event.ctrlKey || event.metaKey) return;
    // Foot pedals send Page keys; honour them wherever focus is, even on the mode menu or
    // speed slider (which would otherwise take them), but not while typing a number.
    if (event.key in pedalKeys && !event.target.closest('input[type=number],textarea')) {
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
  });
  return { open, setRehearse(fn) { onRehearse = fn; }, get wpm() { return wpm; } };
}
