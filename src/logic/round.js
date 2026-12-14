import { isMastered } from './progress.js';
import { unlockedTiers } from './tiers.js';

export function isPlayable(q, uploads) {
  return q.image?.kind !== 'missing' || !!uploads?.[q.id];
}

function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function priority(p) {
  if (!p) return 1; // nie gesehen
  if (p.wrong > 0 && p.streak === 0) return 0; // zuletzt falsch
  if (isMastered(p)) return 3;
  return 2;
}

export function pickRound(qs, prog, uploads, rng, n = 10) {
  const tiers = unlockedTiers(qs, prog, uploads);
  const classes = [[], [], [], []];
  for (const q of qs) {
    if (!isPlayable(q, uploads) || !tiers.has(q.tier)) continue;
    classes[priority(prog?.[q.id])].push(q);
  }
  const out = [];
  for (const c of classes) {
    for (const q of shuffle(c, rng)) {
      if (out.length >= n) return out;
      out.push(q);
    }
  }
  return out;
}

export function buildOptions(q, rng) {
  return shuffle([...new Set([q.answer, ...q.distractors])], rng);
}
