// Hash router: #home, #kapitel-<id>, #quiz-<id>, #fehlend, #export.
let handler = null;

export const currentView = () => location.hash.replace(/^#/, '') || 'home';

// onView(view) renders one view; render() calls it, and every hash change does too.
let listening = false;

export function initRouter(onView) {
  handler = onView;
  if (listening) return; // a later startApp only swaps the handler
  listening = true;
  window.addEventListener('hashchange', () => render(currentView()));
}

export function render(view) {
  return handler(view);
}

// Splits "kapitel-flags" into { name: 'kapitel', arg: 'flags' }.
export function parseView(view) {
  const m = /^(kapitel|quiz)-([a-z0-9-]+)$/.exec(view);
  if (m) return { name: m[1], arg: m[2] };
  if (view === 'fehlend' || view === 'export' || view === 'home') return { name: view, arg: null };
  return { name: 'home', arg: null };
}
