// Speed is set in spoken words per minute; the reader converts it to pixels per second
// from how tall the poem is on this screen, so the same pace holds at any text size.
export const MIN_WPM = 60, MAX_WPM = 220, DEFAULT_WPM = 130;
export const clampWpm = value => {
  const numeric = Number(value);
  return value == null || value === '' || !Number.isFinite(numeric)
    ? DEFAULT_WPM : Math.max(MIN_WPM, Math.min(MAX_WPM, Math.round(numeric / 5) * 5));
};
export const scrollRate = (wpm, pixelsPerWord) => clampWpm(wpm) / 60 * Math.max(0, pixelsPerWord);
export function nextScroll(position, elapsed, rate, maximum) {
  return Math.min(Math.max(0, maximum), position + rate * Math.max(0, Math.min(elapsed, 80)) / 1000);
}
export function mountPrompter(reader, update, pixelsPerWord) {
  let phase = 'ready';
  let frame = null;
  let previous = null;
  let target = 0;
  let wpm = DEFAULT_WPM;
  const max = () => Math.max(0, reader.scrollHeight - reader.clientHeight);
  function paint() { update(phase); }
  function stop(nextPhase = 'paused') {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    previous = null;
    phase = nextPhase;
    paint();
  }
  function step(now) {
    if (phase !== 'running') return;
    if (previous !== null) {
      const bottom = max();
      target = nextScroll(target, now - previous, scrollRate(wpm, pixelsPerWord()), bottom);
      reader.scrollTop = target;
      if (target >= bottom - 0.1) { stop('finished'); return; }
    }
    previous = now;
    frame = requestAnimationFrame(step);
  }
  function reset() { stop('ready'); reader.scrollTop = 0; target = 0; }
  function pause() { if (phase === 'running') stop(); }
  function toggle() {
    if (phase === 'running') { pause(); return; }
    if (phase === 'finished' || reader.scrollTop >= max() - 1) reader.scrollTop = 0;
    target = reader.scrollTop;
    previous = null;
    phase = 'running';
    paint();
    frame = requestAnimationFrame(step);
  }
  function resize() { reader.style.setProperty('--reading-height', reader.clientHeight + 'px'); }
  const obs = new ResizeObserver(resize);
  obs.observe(reader);
  for (const type of ['wheel', 'touchstart', 'pointerdown']) {
    reader.addEventListener(type, pause, { passive: true });
  }
  reader.addEventListener('keydown', event => {
    // Page keys come from foot pedals and jump between stanzas without pausing.
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) pause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  function jumpTo(y) {
    target = Math.max(0, Math.min(max(), y));
    reader.scrollTop = target;
    if (phase === 'finished' && target < max() - 1) { phase = 'paused'; paint(); }
  }
  return { toggle, pause, reset, resize, jumpTo, get phase() { return phase; }, setWpm: value => { wpm = clampWpm(value); } };
}
