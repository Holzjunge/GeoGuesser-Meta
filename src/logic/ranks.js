import { isPlayable } from './round.js';

export const RANKS = [
  { name: 'Anfänger', at: 0 },
  { name: 'Entdecker', at: 0.01 },
  { name: 'Erfahren', at: 0.05 },
  { name: 'Fortgeschritten', at: 0.15 },
  { name: 'Experte', at: 0.40 },
  { name: 'Profi', at: 0.85 },
];

export function maxXp(qs, uploads) {
  return qs.filter(q => isPlayable(q, uploads)).reduce((s, q) => s + 3 * q.tier * 10, 0);
}

export function rankFor(xp, max) {
  if (!(max > 0)) return { index: 0, name: RANKS[0].name, next: RANKS[1].name, pct: 0 };
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) if (xp >= RANKS[i].at * max) index = i;
  const nextRank = RANKS[index + 1];
  if (!nextRank) return { index, name: RANKS[index].name, next: null, pct: 100 };
  const lo = RANKS[index].at * max;
  const hi = nextRank.at * max;
  const pct = hi > lo ? Math.floor(((xp - lo) / (hi - lo)) * 100) : 0;
  return { index, name: RANKS[index].name, next: nextRank.name, pct: Math.min(100, Math.max(0, pct)) };
}
