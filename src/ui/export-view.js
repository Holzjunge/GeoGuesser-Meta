// Export / import of progress and own images.
import { applyImport, buildExport, parseImport } from '../logic/export.js';
import { h } from './dom.js';

export function renderExport(ctx) {
  const { store } = ctx;
  const status = h('div', { id: 'export-status', 'aria-live': 'polite' });
  const show = (text, error = false) =>
    status.replaceChildren(h('p', { class: error ? 'note error' : 'note' }, text));

  const exportBtn = h('button', { type: 'button', class: 'btn', id: 'export-btn', onclick: async () => {
    exportBtn.disabled = true;
    try {
      const blob = await buildExport(store);
      const day = new Date().toISOString().slice(0, 10);
      await store.download(`geometa-${day}.json`, blob);
      show('Die Exportdatei wurde erstellt.');
    } catch (err) {
      console.warn(err);
      show('Der Export ist fehlgeschlagen.', true);
    } finally {
      exportBtn.disabled = false;
    }
  } }, 'Exportieren');

  const input = h('input', { type: 'file', id: 'import-file', accept: '.json,application/json', onchange: async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const parsed = parseImport(await file.text());
      if (!parsed.ok) return show(parsed.error, true);
      const res = await applyImport(store, parsed.data);
      await ctx.refresh();
      show(`Import abgeschlossen: ${res.progress} Fragen-Fortschritte und ${res.uploads} Bilder übernommen.`);
    } catch (err) {
      show(err?.message || 'Der Import ist fehlgeschlagen.', true);
    }
  } });

  return [
    h('h1', {}, 'Export'),
    h('p', { class: 'lead' }, 'Sichere deinen Fortschritt und deine eigenen Bilder als Datei, oder spiele eine solche Datei wieder ein. Beim Import bleibt jeweils der weitere Fortschritt erhalten.'),
    store.canDownload === false && h('p', { class: 'note', id: 'download-hint' },
      'Das Speichern von Dateien ist hier nicht möglich. Der Export ist in dieser Ansicht nicht verfügbar.'),
    h('div', { class: 'actions' },
      store.canDownload !== false && exportBtn,
      h('label', { class: 'file-btn' }, 'Importieren …', input),
    ),
    status,
  ];
}
