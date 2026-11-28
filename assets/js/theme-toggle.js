/**
 * Theme switching.
 *
 * The initial theme is applied by a small inline script in each page head, so
 * the correct palette is on the document before first paint. This module owns
 * everything after that: reacting to the toggle and persisting the choice.
 * Visitors who have not chosen explicitly always get the light theme.
 */

const STORAGE_KEY = 'gk-theme';
const THEMES = ['light', 'dark'];

function storeTheme(theme) {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // A theme that does not persist is still better than a broken toggle.
  }
}

export function currentTheme() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme) {
  const next = THEMES.includes(theme) ? theme : 'light';
  document.documentElement.setAttribute('data-theme', next);
  syncToggles(next);
  return next;
}

function syncToggles(theme) {
  const nextLabel = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
    button.setAttribute('aria-label', nextLabel);
    button.setAttribute('title', nextLabel);
  });
}

export function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  storeTheme(next);
  return next;
}

export function initThemeToggle() {
  syncToggles(currentTheme());

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-theme-toggle]');
    if (!trigger) return;
    event.preventDefault();
    toggleTheme();
  });
}
