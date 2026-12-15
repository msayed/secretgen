// Runs before first paint (blocking, same-origin script: no CSP hash needed).
// Applies the saved theme and accent to <html> so there is no flash. Keep in sync with src/lib/theme.ts.
(function () {
  var theme = 'system';
  var accent = 'yellow';
  try {
    var saved = JSON.parse(localStorage.getItem('secretgen:prefs:v1') || '{}');
    if (saved.theme === 'light' || saved.theme === 'dark' || saved.theme === 'system') theme = saved.theme;
    if (['yellow', 'blue', 'sea', 'orchid', 'ember', 'rose'].includes(saved.accent)) accent = saved.accent;
  } catch (e) {
    /* storage unavailable or corrupt: defaults */
  }
  var light = theme === 'light' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.documentElement.dataset.accent = accent;
})();
