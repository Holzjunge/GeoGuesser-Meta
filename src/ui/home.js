// Home: all chapters with a mastered/total bar.
import { isMastered } from '../logic/progress.js';
import { isPlayable } from '../logic/round.js';
import { h, bar, pctOf } from './dom.js';

export function chapterStats(qs, progress, uploads) {
  const playable = qs.filter((q) => isPlayable(q, uploads));
  return { total: playable.length, mastered: playable.filter((q) => isMastered(progress[q.id])).length };
}

export function renderHome(ctx) {
  const { content, state } = ctx;
  const rows = content.chapters.map((c) => {
    const qs = content.questions.filter((q) => q.chapter === c.id);
    const { total, mastered } = chapterStats(qs, state.progress, state.uploads);
    return h('li', {},
      h('a', { class: 'row chapter', href: `#kapitel-${c.id}` },
        h('span', { class: 'row-title' }, c.title),
        bar(pctOf(mastered, total), `${c.title}: ${mastered} von ${total} gemeistert`),
        h('span', { class: 'row-count num' }, `${mastered}/${total}`),
      ),
    );
  });
  return [
    h('h1', {}, 'Kapitel'),
    h('p', { class: 'lead' }, 'Wähle ein Kapitel. Eine Frage gilt als gemeistert, wenn du sie dreimal in Folge richtig beantwortest.'),
    h('ul', { class: 'rows' }, rows),
  ];
}
