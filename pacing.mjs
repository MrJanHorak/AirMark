export const MIN_BPM = 40, MAX_BPM = 160, DEFAULT_BPM = 72;
export function normalizeBpm(value) {
  const number = Number(value);
  return value === '' || !Number.isFinite(number)
    ? DEFAULT_BPM : Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(number)));
}
export function elapsedMs(now, started, previous = 0) {
  return previous + (started === null ? 0 : Math.max(0, now - started));
}
export function formatElapsed(ms) {
  const seconds = Math.floor(ms / 1000);
  const two = n => String(n).padStart(2, '0');
  if (seconds >= 3600) return Math.floor(seconds / 3600) + ':' + two(Math.floor(seconds / 60) % 60) + ':' + two(seconds % 60);
  return two(Math.floor(seconds / 60)) + ':' + two(seconds % 60);
}
export function beatIndex(elapsed, bpm) {
  return Math.floor(Math.max(0, elapsed) * normalizeBpm(bpm) / 60_000) % 4;
}

// How the timer compares with a time limit: 'near' in the last 15 seconds, then 'over'.
export function limitState(ms, limit) {
  if (!limit) return 'none';
  const seconds = ms / 1000;
  return seconds >= limit ? 'over' : seconds >= limit - 15 ? 'near' : 'under';
}
// getLimit gives the time limit in seconds; onSave, when given, saves a finished run.
export function mountPacing(root, getLimit = () => null, getSaver = () => null) {
  const pick = id => root.querySelector('#' + id);
  const timer = pick('timer-display'), start = pick('timer-toggle'), reset = pick('timer-reset');
  const pulse = pick('pulse-toggle'), bpm = pick('tempo');
  const dock = pick('pacing-dock'), dockTime = pick('dock-time'), dockBeat = pick('dock-beat');
  const dots = Array.from(root.querySelectorAll('.pulse-dot'));
  let timerStart = null, bank = 0, beatStart = null, frame = null;
  let tempo = DEFAULT_BPM, lastSecond = '', lastBeat = -1;
  function paint(now) {
    const ms = elapsedMs(now, timerStart, bank);
    const currentTime = formatElapsed(ms);
    if (currentTime !== lastSecond) {
      const limit = getLimit();
      const state = limitState(ms, limit);
      timer.textContent = currentTime;
      dockTime.textContent = currentTime + (limit ? ' of ' + formatElapsed(limit * 1000) : '');
      for (const node of [timer, dockTime]) node.dataset.limit = state;
      if (state !== timer.dataset.announced && (state === 'near' || state === 'over')) {
        pick('timer-alert').textContent = state === 'near' ? '15 seconds left.' : 'Over the time limit.';
      }
      timer.dataset.announced = state;
      lastSecond = currentTime;
    }
    const currentBeat = beatStart === null ? -1 : beatIndex(now - beatStart, tempo);
    if (currentBeat !== lastBeat) {
      dots.forEach((dot, i) => dot.classList.toggle('is-beat', i === currentBeat));
      dockBeat.textContent = currentBeat === -1 ? '' : 'Beat ' + (currentBeat + 1) + '/4';
      lastBeat = currentBeat;
    }
  }
  function tick(now) {
    frame = null;
    paint(now);
    if (timerStart !== null || beatStart !== null) frame = requestAnimationFrame(tick);
  }
  let saved = false;
  function refresh() {
    const save = pick('timer-save');
    // A run can be saved once the timer is stopped on at least five seconds.
    save.hidden = !getSaver() || timerStart !== null || bank < 5000 || saved;
    save.textContent = 'Save run (' + formatElapsed(bank) + ')';
    const limit = getLimit();
    pick('timer-limit').textContent = limit ? 'Limit ' + formatElapsed(limit * 1000) : '';
    lastSecond = '';
    dockTime.hidden = timerStart === null && bank === 0;
    dockBeat.hidden = beatStart === null;
    dock.hidden = dockTime.hidden && dockBeat.hidden;
    start.textContent = timerStart !== null ? 'Pause timer' : bank > 0 ? 'Resume timer' : 'Start timer';
    reset.disabled = timerStart === null && bank === 0;
    pulse.setAttribute('aria-pressed', String(beatStart !== null));
    const badge = pick('pulse-state');
    badge.textContent = beatStart === null ? 'Off' : 'On';
    if (frame !== null) cancelAnimationFrame(frame);
    tick(performance.now());
  }
  pick('timer-save').onclick = () => {
    const seconds = Math.round(bank / 1000);
    getSaver()?.(seconds);
    saved = true;
    pick('timer-alert').textContent = 'Run saved: ' + formatElapsed(seconds * 1000) + '.';
    refresh();
    reset.focus();
  };
  start.onclick = () => {
    saved = false;
    const now = performance.now();
    if (timerStart === null) timerStart = now;
    else { bank = elapsedMs(now, timerStart, bank); timerStart = null; }
    refresh();
  };
  reset.onclick = () => { bank = 0; timerStart = null; saved = false; pick('timer-alert').textContent = ''; refresh(); start.focus(); };
  bpm.onchange = () => {
    tempo = normalizeBpm(bpm.value);
    bpm.value = tempo;
    if (beatStart !== null) beatStart = performance.now();
    refresh();
  };
  pulse.onclick = () => {
    bpm.onchange();
    beatStart = beatStart === null ? performance.now() : null;
    refresh();
  };
  refresh();
  return () => {
    timerStart = null; bank = 0; beatStart = null; saved = false; pick('timer-alert').textContent = ''; refresh();
    pick('pacing').open = false;
  };
}
