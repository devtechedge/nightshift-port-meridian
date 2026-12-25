/* NIGHTSHIFT: PORT MERIDIAN - pre-paint theme boot.
   Runs as a blocking same-origin classic script before the stylesheet and bundle so
   the stored light/dark theme is on <html> before first paint (no flash of the wrong theme).
   Works under CSP script-src 'self' because it is a file, not an inline script. */
(function () {
  var root = document.documentElement;
  var theme = "dark";
  try {
    var stored = window.localStorage.getItem("nightshift.theme.v1");
    if (stored === "light" || stored === "dark") theme = stored;
  } catch (e) {
    /* storage unavailable: keep the default dark theme */
  }
  root.setAttribute("data-theme", theme);
  root.style.colorScheme = theme;
  try {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#dfe5ec" : "#05070b");
  } catch (e) {
    /* ignore */
  }
})();
