/* ==========================================================================
   MilkMate — Shared Theme Controller (js/theme.js)
   PART 4: Manages [data-theme="light|dark"] on <html>, localStorage persistence,
   prefers-color-scheme fallback, cross-tab storage sync, and 250ms transition.
   ========================================================================== */

(function (global) {
  'use strict';

  var THEME_KEY = 'milkmate_theme_v1';
  var boundButtons = [];

  function getPreferredTheme() {
    try {
      var saved = global.localStorage.getItem(THEME_KEY);
      if (saved === 'dark' || saved === 'light') return saved;
    } catch (e) {}
    return global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme(theme, animate) {
    var root = document.documentElement;
    if (animate) {
      root.classList.add('theme-animate');
      clearTimeout(root._themeTimer);
      root._themeTimer = setTimeout(function () {
        root.classList.remove('theme-animate');
      }, 280);
    }
    root.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
    updateAllToggleButtons();
  }

  function createThemeIcon(isDark) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', '17');
    svg.setAttribute('height', '17');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');

    function p(d) {
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', d);
      svg.appendChild(path);
    }

    if (isDark) {
      p('M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4');
      var c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', '12');
      c.setAttribute('r', '4');
      svg.appendChild(c);
    } else {
      p('M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z');
    }
    return svg;
  }

  function updateButtonUI(btn) {
    if (!btn) return;
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.textContent = '';
    btn.appendChild(createThemeIcon(isDark));
    var lbl = document.createElement('span');
    lbl.textContent = isDark ? 'Light' : 'Dark';
    btn.appendChild(lbl);
    btn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
    btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  }

  function updateAllToggleButtons() {
    boundButtons.forEach(updateButtonUI);
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
    var next = current === 'dark' ? 'light' : 'dark';
    try {
      global.localStorage.setItem(THEME_KEY, next);
    } catch (e) {}
    applyTheme(next, true);
  }

  function bindToggle(btnId) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    if (boundButtons.indexOf(btn) === -1) {
      boundButtons.push(btn);
      btn.addEventListener('click', toggleTheme);
    }
    updateButtonUI(btn);
  }

  // Sync theme across open pages / tabs via storage event
  global.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
      applyTheme(e.newValue, true);
    }
  });

  // Follow system preference if user hasn't saved an explicit choice
  if (global.matchMedia) {
    var mq = global.matchMedia('(prefers-color-scheme: dark)');
    var onMqChange = function () {
      try {
        if (!global.localStorage.getItem(THEME_KEY)) {
          applyTheme(mq.matches ? 'dark' : 'light', true);
        }
      } catch (e) {}
    };
    if (mq.addEventListener) mq.addEventListener('change', onMqChange);
  }

  global.MilkMate = global.MilkMate || {};
  global.MilkMate.Theme = {
    THEME_KEY: THEME_KEY,
    getPreferredTheme: getPreferredTheme,
    applyTheme: applyTheme,
    toggleTheme: toggleTheme,
    bindToggle: bindToggle
  };
})(window);
