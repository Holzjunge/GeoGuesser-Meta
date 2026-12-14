// Missing images: every question whose picture is still a placeholder.
import { h } from './dom.js';

export const missingQuestions = (content, uploads) =>
  content.questions.filter((q) => q.image?.kind === 'missing' && !uploads[q.id]);

export function renderMissing(ctx) {
  const { content, state } = ctx;
  const list = missingQuestions(content, state.uploads);
  const title = new Map(content.chapters.map((c) => [c.id, c.title]));
  return [
    h('h1', {}, 'Fehlende Bilder'),
    h('p', { class: 'lead' }, list.length
      ? 'Für diese Fragen gibt es noch kein Bild. Sie kommen ins Quiz, sobald ein Bild da ist.'
      : 'Alle Fragen haben ein Bild.'),
    list.length > 0 && h('ul', { class: 'rows' }, list.map((q) =>
      h('li', { class: 'missing-item' },
        h('div', { class: 'row simple' },
          h('span', { class: 'row-title' }, q.missingLabel ?? q.id),
          h('span', { class: 'row-note' }, `${title.get(q.chapter) ?? q.chapter} · Stufe ${q.tier}`),
        ),
      ))),
  ];
}
