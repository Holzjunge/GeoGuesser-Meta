import { isMastered } from './progress.js';
import { isPlayable } from './round.js';

export function unlockedTiers(qs, prog, uploads) {
  const open = new Set([1]);
  for (const tier of [1, 2]) {
    if (!open.has(tier)) break;
    const playable = qs.filter(q => q.tier === tier && isPlayable(q, uploads));
    const done = playable.filter(q => isMastered(prog?.[q.id])).length;
    if (playable.length === 0 || done / playable.length >= 0.7) open.add(tier + 1);
  }
  return open;
}
