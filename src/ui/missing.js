// Missing images: every question whose picture is still a placeholder.
import { h } from './dom.js';
import { resizeImage } from './resize.js';

// File picker that resizes + stores an upload for question q. Returns null when the store cannot upload.
// onDone(message, ok) is called after a finished attempt (the store was changed only when ok).
export function uploadControl(ctx, q, { label = 'Bild hochladen', onDone } = {}) {
  if (!ctx.store.canUpload) return null;
  const status = h('p', { class: 'upload-status', role: 'status', 'aria-live': 'polite' });
  const input = h('input', { type: 'file', accept: 'image/*', 'aria-label': `${label}: ${q.missingLabel ?? q.id}`, onchange: async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    input.disabled = true;
    status.className = 'upload-status';
    status.textContent = 'Bild wird verarbeitet …';
    let ok = false;
    let msg;
    try {
      await ctx.store.upload(q.id, await resizeImage(file));
      await ctx.refresh();
      ok = true;
      msg = 'Bild gespeichert.';
    } catch (err) {
      console.warn(err);
      msg = err?.message === 'Bild konnte nicht gelesen werden'
        ? 'Bild konnte nicht gelesen werden. Bitte wähle ein Foto (JPG, PNG, WebP).'
        : 'Das Bild konnte nicht gespeichert werden.';
    } finally {
      input.disabled = false;
    }
    status.className = ok ? 'upload-status' : 'upload-status error';
    status.textContent = msg;
    onDone?.(msg, ok);
  } });
  return h('div', { class: 'upload' }, h('label', { class: 'file-btn' }, label, input), status);
}

export const missingQuestions = (content, uploads) =>
  content.questions.filter((q) => q.image?.kind === 'missing' && !uploads[q.id]);

export function renderMissing(ctx) {
  const { content, state } = ctx;
  const list = missingQuestions(content, state.uploads);
  const title = new Map(content.chapters.map((c) => [c.id, c.title]));
  const notice = h('p', { class: 'note', role: 'status', 'aria-live': 'polite', hidden: true });
  return [
    h('h1', {}, 'Fehlende Bilder'),
    h('p', { class: 'lead' }, list.length
      ? 'Für diese Fragen gibt es noch kein Bild. Sie kommen ins Quiz, sobald ein Bild da ist.'
      : 'Alle Fragen haben ein Bild.'),
    notice,
    list.length > 0 && h('ul', { class: 'rows' }, list.map((q) => {
      const li = h('li', { class: 'missing-item' },
        h('div', { class: 'row simple' },
          h('span', { class: 'row-title' }, q.missingLabel ?? q.id),
          h('span', { class: 'row-note' }, `${title.get(q.chapter) ?? q.chapter} · Stufe ${q.tier}`),
        ),
        uploadControl(ctx, q, { onDone: (msg, ok) => {
          if (!ok) return;
          li.remove();
          notice.hidden = false;
          notice.textContent = `${msg} „${q.missingLabel ?? q.id}“ ist jetzt im Quiz spielbar.`;
        } }),
      );
      return li;
    })),
  ];
}
