'use strict';

(() => {
  const storageKey = 'silembur:theme';
  const root = document.documentElement;
  let theme = 'light';
  try {
    if (localStorage.getItem(storageKey) === 'dark') theme = 'dark';
  } catch (_) { /* The active tab can still change theme. */ }
  root.dataset.theme = theme;

  function sync(container = document) {
    const active = root.dataset.theme === 'dark';
    for (const button of container.querySelectorAll('[data-theme-toggle]')) {
      button.setAttribute('aria-pressed', String(active));
    }
  }

  function apply(next, persist = false) {
    root.dataset.theme = next === 'dark' ? 'dark' : 'light';
    if (persist) {
      try { localStorage.setItem(storageKey, root.dataset.theme); }
      catch (_) { /* Storage is optional. */ }
    }
    sync();
  }

  document.addEventListener('click', event => {
    if (event.target.closest?.('[data-theme-toggle]')) {
      apply(root.dataset.theme === 'dark' ? 'light' : 'dark', true);
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey) apply(event.newValue);
  });
  document.addEventListener('DOMContentLoaded', () => sync());
  window.SilemburTheme = Object.freeze({sync});
})();
