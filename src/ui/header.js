// Header: rank name, bar to the next rank, total XP.
import { maxXp, rankFor } from '../logic/ranks.js';

export function rankOf(content, meta, uploads) {
  return rankFor(meta.totalXp, maxXp(content.questions, uploads));
}

export function renderHeader(content, meta, uploads, { showSyncHint = false } = {}) {
  const rank = rankOf(content, meta, uploads);
  document.getElementById('rank').textContent = rank.name;
  document.getElementById('rank-fill').style.width = `${rank.pct}%`;
  document.getElementById('rank-pct').textContent = `${rank.pct} %`;
  const bar = document.querySelector('#rank-box .bar');
  bar.setAttribute('aria-valuenow', rank.pct);
  bar.title = rank.next ? `${rank.pct} % bis ${rank.next}` : 'Höchster Rang erreicht';
  document.getElementById('xp').textContent = `${meta.totalXp} XP`;
  document.getElementById('sync-hint').hidden = !showSyncHint;
  return rank;
}
