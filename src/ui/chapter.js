// Chapter view: tiers 1–3 with mastered/total, lock hints, start button.
import { isMastered } from '../logic/progress.js';
import { isPlayable, pickRound } from '../logic/round.js';
import { unlockedTiers } from '../logic/tiers.js';
import { h, bar, pctOf } from './dom.js';

export const NO_PLAYABLE = 'In diesem Kapitel gibt es noch keine spielbaren Fragen. Fehlende Bilder kannst du später selbst ergänzen.';

export function renderChapter(ctx, chapter) {
  const { content, state } = ctx;
  const qs = content.questions.filter((q) => q.chapter === chapter.id);
  const open = unlockedTiers(qs, state.progress, state.uploads);
  const stats = [1, 2, 3].map((tier) => {
    const playable = qs.filter((q) => q.tier === tier && isPlayable(q, state.uploads));
    return { tier, total: playable.length, mastered: playable.filter((q) => isMastered(state.progress[q.id])).length };
  });

  const rows = stats.map(({ tier, total, mastered }) => {
    const locked = !open.has(tier);
    let note = null;
    if (locked) {
      const prev = stats[tier - 2];
      const missing = Math.max(0, Math.ceil((prev.total * 7) / 10) - prev.mastered);
      note = h('span', { class: 'row-note' },
        `Gesperrt: noch ${missing} ${missing === 1 ? 'Frage' : 'Fragen'} in Stufe ${tier - 1} meistern`);
    }
    return h('li', {},
      h('div', { class: locked ? 'row locked' : 'row' },
        h('span', { class: 'row-title' }, `Stufe ${tier}`),
        bar(pctOf(mastered, total), `Stufe ${tier}: ${mastered} von ${total} gemeistert`),
        h('span', { class: 'row-count num' }, `${mastered}/${total}`),
        note,
      ),
    );
  });

  const canPlay = pickRound(qs, state.progress, state.uploads, Math.random, 1).length > 0;
  return [
    h('a', { class: 'back', href: '#home' }, '← Alle Kapitel'),
    h('h1', {}, chapter.title),
    h('p', { class: 'lead' }, 'Stufe 2 und 3 werden frei, wenn du 70 % der vorigen Stufe gemeistert hast.'),
    h('ul', { class: 'rows' }, rows),
    canPlay
      ? h('div', { class: 'actions' }, h('a', { class: 'btn', id: 'start', href: `#quiz-${chapter.id}` }, 'Runde starten'))
      : h('p', { class: 'note' }, NO_PLAYABLE),
  ];
}
