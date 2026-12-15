// Quiz round: picture + 4 answers → feedback with explanation → next; result at the end.
import { applyAnswer } from '../logic/progress.js';
import { buildOptions, pickRound } from '../logic/round.js';
import { h, bar, pctOf, answerLabel } from './dom.js';
import { rankOf } from './header.js';
import { NO_PLAYABLE } from './chapter.js';
import { uploadControl } from './missing.js';

function picture(q, uploads) {
  const upload = uploads[q.id];
  const kind = q.image?.kind;
  let inner;
  if (upload) inner = h('img', { src: upload.url, alt: 'Eigenes Bild zur Frage' });
  else if (kind === 'photo' || kind === 'svg' || kind === 'flag') {
    inner = h('img', { src: q.image.src, alt: kind === 'flag' ? 'Flagge' : 'Bild zur Frage', class: kind === 'flag' ? 'flag' : null });
  } else if (kind === 'text') inner = h('div', { class: 'pic-text', lang: 'und' }, q.image.text);
  else inner = h('div', { class: 'pic-missing' }, `Fehlt: ${q.missingLabel ?? 'Bild'}`);
  return h('div', { class: 'pic' }, inner);
}

function photoCredit(q, uploads) {
  if (uploads[q.id] || q.image?.kind !== 'photo') return null;
  const { credit, license, sourceUrl } = q.image;
  const parts = [`Foto: ${credit ?? 'unbekannt'}`, license ? `, ${license}` : ''];
  const link = typeof sourceUrl === 'string' && sourceUrl.startsWith('https://')
    ? [' · ', h('a', { href: sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Quelle')]
    : [];
  return h('p', { class: 'credit' }, ...parts, ...link);
}

export function renderQuiz(ctx, chapter) {
  const { content, store } = ctx;
  const qs = content.questions.filter((q) => q.chapter === chapter.id);
  const round = pickRound(qs, ctx.state.progress, ctx.state.uploads, Math.random, 10);
  const head = [
    h('a', { class: 'back', href: `#kapitel-${chapter.id}` }, `← ${chapter.title}`),
  ];
  if (round.length === 0) return [...head, h('h1', {}, chapter.title), h('p', { class: 'note' }, NO_PLAYABLE)];

  const box = h('div', { class: 'quiz' });
  const startRank = rankOf(content, ctx.state.meta, ctx.state.uploads);
  let i = 0;
  let right = 0;
  let gained = 0;
  let gainedEl = null;

  function showQuestion() {
    const q = round[i];
    const options = buildOptions(q, Math.random);
    const buttons = options.map((value) =>
      h('button', { type: 'button', class: 'answer', onclick: () => answer(q, value, buttons, options) },
        answerLabel(value, content.countries)));
    box.replaceChildren(
      h('div', { class: 'quiz-meta' }, h('span', { class: 'num' }, `Frage ${i + 1} von ${round.length}`), (gainedEl = h('span', { class: 'num' }, `+${gained} XP`))),
      h('div', { class: 'quiz-bar' }, bar(pctOf(i, round.length), 'Fortschritt der Runde')),
      h('h1', { class: 'prompt' }, q.prompt ?? chapter.prompt),
      picture(q, ctx.state.uploads),
      h('div', { class: 'answers' }, buttons),
    );
  }

  // Feedback screen: put an own picture over the existing one, or remove it again.
  function ownImageControls(q) {
    if (!store.canUpload) return null;
    const note = h('p', { class: 'upload-status', role: 'status', 'aria-live': 'polite' });
    const wrap = h('div', { class: 'upload own-image' });
    const draw = () => {
      const has = !!ctx.state.uploads[q.id];
      wrap.replaceChildren(...[
        uploadControl(ctx, q, { label: 'Eigenes Bild hochladen', onDone: (msg, ok) => {
          if (ok) { draw(); note.textContent = 'Eigenes Bild gespeichert.'; }
        } }),
        has && h('button', { type: 'button', class: 'btn secondary', onclick: async () => {
          try {
            await store.removeUpload(q.id);
            await ctx.refresh();
            note.textContent = 'Eigenes Bild entfernt.';
          } catch (err) {
            console.warn(err);
            note.textContent = 'Das Bild konnte nicht entfernt werden.';
          }
          draw();
        } }, 'Eigenes Bild entfernen'),
        note,
      ].filter(Boolean));
    };
    draw();
    return wrap;
  }

  // Feedback shows at once; the save runs in the background, in order with earlier saves.
  function answer(q, value, buttons, options) {
    const correct = value === q.answer;
    buttons.forEach((b, k) => {
      b.disabled = true;
      if (options[k] === q.answer) b.classList.add('ok');
      else if (options[k] === value) b.classList.add('bad');
    });
    if (correct) right++;
    const { progress, xp } = applyAnswer(ctx.state.progress[q.id], q, correct, Date.now());
    ctx.state.progress = { ...ctx.state.progress, [q.id]: progress };
    ctx.state.meta = { ...ctx.state.meta, totalXp: ctx.state.meta.totalXp + xp };
    gained += xp;
    ctx.updateHeader();

    const fb = h('div', { class: 'feedback', 'aria-live': 'polite' });
    const last = i === round.length - 1;
    let advanced = false;
    const next = h('button', { type: 'button', class: 'btn', onclick: () => {
      if (advanced) return; // one-shot: a double tap must not skip a question
      advanced = true;
      i++;
      if (last) showResult();
      else showQuestion();
      box.querySelector('button, a')?.focus();
    } }, last ? 'Ergebnis' : 'Weiter');
    fb.append(...[
      h('p', { class: correct ? 'verdict ok' : 'verdict bad' },
        correct ? 'Richtig!' : `Falsch. Richtig ist: ${answerLabel(q.answer, content.countries)}`),
      h('p', {}, q.explain),
      photoCredit(q, ctx.state.uploads),
      ownImageControls(q),
      h('div', { class: 'actions' }, next),
    ].filter(Boolean));
    box.append(fb);
    gainedEl.textContent = `+${gained} XP`;
    next.focus();

    ctx.enqueueSave(async () => {
      await store.saveProgress(q.id, progress);
      if (xp > 0) await store.addXp(xp);
    }).catch((err) => {
      console.warn(err);
      fb.querySelector('.actions')
        ?.before(h('p', { class: 'note error' }, 'Die Antwort konnte nicht gespeichert werden.'));
    });
  }

  function showResult() {
    const rank = rankOf(content, ctx.state.meta, ctx.state.uploads);
    box.replaceChildren(...[
      h('h1', {}, 'Runde beendet'),
      h('p', { class: 'score num' }, `${right}/${round.length}`),
      h('p', { class: 'lead' }, `${right} von ${round.length} richtig · +${gained} XP`),
      rank.index > startRank.index && h('p', { class: 'note up' }, `Neuer Rang: ${rank.name}`),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', onclick: () => ctx.rerender() }, 'Nächste Runde'),
        h('a', { class: 'btn secondary', href: `#kapitel-${chapter.id}` }, 'Zum Kapitel'),
      ),
    ].filter(Boolean));
  }

  showQuestion();
  return [...head, box];
}
