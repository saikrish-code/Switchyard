// Runs before first paint, so the page never flashes the wrong theme. A separate file instead of an
// inline script keeps a strict Content-Security-Policy possible later. Dark is the default.
try {
  var stored = localStorage.getItem('switchyard-theme');
  document.documentElement.classList.toggle('dark', stored !== 'light');
} catch {
  document.documentElement.classList.add('dark');
}
