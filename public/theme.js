// Runs before first paint so the window never flashes the wrong theme.
try {
  var saved = localStorage.getItem("opentune-theme");
  if (saved === "light" || saved === "dark") {
    document.documentElement.setAttribute("data-theme", saved);
  }
} catch (e) {}
