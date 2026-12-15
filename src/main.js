// App start: wires store + content into the views; boot code at the bottom.
import { loadContent } from './data.js';
import { createLocalStore } from './store/store-local.js';
import { pickStore } from './store/pick-store.js';
import { createSaveQueue } from './save-queue.js';
import { initRouter, render, currentView, parseView } from './router.js';
import { h } from './ui/dom.js';
import { renderHeader } from './ui/header.js';
import { renderHome } from './ui/home.js';
import { renderChapter } from './ui/chapter.js';
import { renderQuiz } from './ui/quiz.js';
import { renderMissing, missingQuestions } from './ui/missing.js';
import { renderExport } from './ui/export-view.js';

const VIEWS = {
  home: renderHome,
  fehlend: renderMissing,
  export: renderExport,
  kapitel: renderChapter,
  quiz: renderQuiz,
};

// The "not signed in" note shows only once the store choice is final (pickStore settled on local).
let hintVisible = false;
// Shows the hint in the running app without re-rendering the current view.
function showSyncHint() {
  hintVisible = true;
  document.getElementById('sync-hint').hidden = false;
}

export function startApp({ store, content }) {
  const main = document.getElementById('view');
  const navMissing = document.getElementById('nav-missing');
  let token = 0;

  // Answer saves run one after another so writes to the same doc keep their order;
  // a hung save rejects after 15 s and holds up a refresh for at most 3 s.
  const saves = createSaveQueue();

  const ctx = {
    store,
    content,
    state: { progress: {}, meta: { totalXp: 0 }, uploads: {} },
    // Queues fn behind earlier saves; the returned promise settles with fn's result (or a timeout).
    enqueueSave: (fn) => saves.enqueue(fn),
    // Header + menu from ctx.state (no store read).
    updateHeader() {
      const { meta, uploads } = ctx.state;
      renderHeader(content, meta, uploads, { showSyncHint: hintVisible && !store.synced });
      navMissing.textContent = `Fehlende Bilder (${missingQuestions(content, uploads).length})`;
    },
    // Reloads progress/meta/uploads from the store (after pending saves, max 3 s) and updates header + menu.
    async refresh() {
      await saves.settled();
      const [progress, meta, uploads] = await Promise.all([
        store.loadProgress(),
        store.loadMeta(),
        store.loadUploads(),
      ]);
      ctx.state = { progress, meta, uploads };
      ctx.updateHeader();
    },
    rerender: () => render(currentView()),
  };

  async function show(view) {
    const mine = ++token;
    const { name, arg } = parseView(view);
    let nodes;
    try {
      await ctx.refresh();
      if (arg !== null) {
        const chapter = content.chapters.find((c) => c.id === arg);
        nodes = chapter
          ? VIEWS[name](ctx, chapter)
          : [h('h1', {}, 'Kapitel nicht gefunden'), h('a', { class: 'back', href: '#home' }, '← Alle Kapitel')];
      } else {
        nodes = VIEWS[name](ctx);
      }
    } catch (err) {
      console.warn(err);
      nodes = [h('h1', {}, 'Fehler'), h('p', { class: 'note error' }, 'Diese Ansicht konnte nicht geladen werden.')];
    }
    if (mine !== token) return;
    main.replaceChildren(...[nodes].flat().filter(Boolean));
    for (const a of document.querySelectorAll('.foot a')) {
      if (a.getAttribute('href') === `#${name}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  initRouter(show);
  return render(currentView());
}

// ---- Boot: local store first, swapped for the cloud store once it is served ----

// Missing file (HTTP 404) → Error with code NOT_FOUND (empty chapter); every other failure throws.
async function fetchJson(path) {
  const res = await fetch(path);
  if (res.status === 404) {
    const err = new Error(`Datei fehlt: ${path}`);
    err.code = 'NOT_FOUND';
    throw err;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} beim Laden von ${path}`);
  return res.json();
}

async function boot() {
  let content;
  try {
    content = await loadContent(fetchJson);
  } catch (err) {
    console.warn(err);
    document.getElementById('view').replaceChildren(
      h('h1', {}, 'Fehler'),
      h('p', { class: 'note error' }, 'Die Inhalte konnten nicht geladen werden. Bitte lade die Seite neu.'),
    );
    return;
  }
  const local = createLocalStore();
  // Render at once with local data, without the hint (the choice is not final yet).
  await startApp({ store: local, content });
  const store = await pickStore({ claude: window.claude, local });
  if (store !== local) await startApp({ store, content });
  else {
    showSyncHint();
    // useDownloads may have changed canDownload: refresh the export view if it is open.
    if (currentView() === 'export') render('export');
  }
}

boot();
