export const DEFAULT_SCROLL_SPEED = 4;
export const clampSpeed = value => {
  const numeric = Number(value);
  return value == null || value === '' || !Number.isFinite(numeric)
    ? DEFAULT_SCROLL_SPEED : Math.max(1, Math.min(10, Math.round(numeric)));
};
export const scrollRate = speed => 8 + 2.7 * clampSpeed(speed) ** 1.5;
export function nextScroll(position, elapsed, speed, maximum) {
  return Math.min(Math.max(0, maximum), position + scrollRate(speed) * Math.max(0, Math.min(elapsed, 80)) / 1000);
}
export function mountPrompter(reader, update) {
  let phase = 'ready';
  let frame = null;
  let previous = null;
  let target = 0;
  let speed = DEFAULT_SCROLL_SPEED;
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
      target = nextScroll(target, now - previous, speed, bottom);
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
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) pause();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  return { toggle, pause, reset, resize, setSpeed: value => { speed = clampSpeed(value); } };
}
