const key = 'airmark.appearance.v1';
export const normalizeAppearance = choice => ['light', 'dark'].includes(choice) ? choice : 'system';

export function resolveAppearance(choice, systemDark) {
  const preferred = normalizeAppearance(choice);
  return preferred === 'system' ? (systemDark ? 'dark' : 'light') : preferred;
}

export function mountAppearance() {
  const root = document.documentElement;
  const controls = ['appearance-editor', 'appearance-stage']
    .map(id => document.getElementById(id)).filter(Boolean);
  const preference = window.matchMedia('(prefers-color-scheme: dark)');
  let choice = 'system';

  try { choice = normalizeAppearance(window.localStorage.getItem(key)); }
  catch { /* The controls still work in this session. */ }

  function paint() {
    const theme = resolveAppearance(choice, preference.matches);
    root.dataset.theme = theme;
    const swatch = theme === 'dark' ? '#171c19' : '#eeeae0';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', swatch);
    for (const control of controls) control.value = choice;
  }
  for (const control of controls) {
    control.addEventListener('change', () => {
      choice = normalizeAppearance(control.value);
      try { window.localStorage.setItem(key, choice); }
      catch { /* Keep the current preference until this page is closed. */ }
      paint();
    });
  }
  preference.addEventListener?.('change', paint);
  window.addEventListener('storage', event => {
    if (event.key !== key) return;
    choice = normalizeAppearance(event.newValue);
    paint();
  });
  paint();
}
