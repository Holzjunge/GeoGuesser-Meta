import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAnswer, isMastered } from '../src/logic/progress.js';
import { isPlayable, pickRound, buildOptions } from '../src/logic/round.js';
import { unlockedTiers } from '../src/logic/tiers.js';
import { RANKS, maxXp, rankFor } from '../src/logic/ranks.js';

function lcg(seed = 1) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const Q = (id, tier, kind = 'text') => ({
  id, chapter: 'c', tier, image: { kind, text: 'x' }, answer: 'A', distractors: ['B', 'C', 'D'],
});
const mastered = { streak: 3, correct: 3, wrong: 0, lastSeen: 1 };

test('applyAnswer: new + correct tier2', () => {
  const r = applyAnswer(undefined, Q('a', 2), true, 500);
  assert.equal(r.progress.streak, 1);
  assert.equal(r.progress.correct, 1);
  assert.equal(r.progress.lastSeen, 500);
  assert.equal(r.xp, 20);
});

test('applyAnswer: 3 correct -> mastered, 4th gives half xp', () => {
  const q = Q('a', 3);
  let p;
  for (let i = 0; i < 3; i++) p = applyAnswer(p, q, true, i).progress;
  assert.equal(isMastered(p), true);
  const r = applyAnswer(p, q, true, 9);
  assert.equal(r.xp, 15);
  assert.equal(r.progress.streak, 4);
});

test('applyAnswer: wrong resets streak, no xp', () => {
  const r = applyAnswer(mastered, Q('a', 1), false, 77);
  assert.equal(r.progress.streak, 0);
  assert.equal(r.progress.wrong, 1);
  assert.equal(r.xp, 0);
  assert.equal(r.progress.lastSeen, 77);
  assert.equal(mastered.streak, 3, 'input not mutated');
});

test('isMastered', () => {
  assert.equal(isMastered(undefined), false);
  assert.equal(isMastered({ streak: 2 }), false);
  assert.equal(isMastered({ streak: 3 }), true);
});

test('isPlayable', () => {
  assert.equal(isPlayable(Q('a', 1, 'missing'), {}), false);
  assert.equal(isPlayable(Q('a', 1, 'missing'), { a: {} }), true);
  assert.equal(isPlayable(Q('a', 1), {}), true);
});

function tier1(n, masteredCount) {
  const qs = [], prog = {};
  for (let i = 0; i < n; i++) {
    qs.push(Q('t' + i, 1));
    if (i < masteredCount) prog['t' + i] = mastered;
  }
  qs.push(Q('x', 2));
  return { qs, prog };
}

test('unlockedTiers', () => {
  let { qs, prog } = tier1(10, 0);
  assert.deepEqual([...unlockedTiers(qs, {}, {})], [1]);
  ({ qs, prog } = tier1(10, 7));
  assert.deepEqual([...unlockedTiers(qs, prog, {})].sort(), [1, 2]);
  ({ qs, prog } = tier1(10, 6));
  assert.deepEqual([...unlockedTiers(qs, prog, {})], [1]);
});

test('unlockedTiers: empty tier does not block; missing not counted', () => {
  const qs = [Q('b', 2), Q('c', 3)];
  assert.deepEqual([...unlockedTiers(qs, {}, {})].sort(), [1, 2]);
  assert.deepEqual([...unlockedTiers(qs, { b: mastered }, {})].sort(), [1, 2, 3]);
  const qs2 = [Q('a', 1), ...Array.from({ length: 5 }, (_, i) => Q('m' + i, 1, 'missing')), Q('b', 2)];
  assert.deepEqual([...unlockedTiers(qs2, { a: mastered }, {})].sort(), [1, 2]);
});

test('rankFor', () => {
  assert.deepEqual(rankFor(0, 100), { index: 0, name: 'Anfänger', next: 'Entdecker', pct: 0 });
  const top = rankFor(100, 100);
  assert.equal(top.name, 'Profi');
  assert.equal(top.next, null);
  assert.equal(top.pct, 100);
  const z = rankFor(0, 0);
  assert.equal(z.name, 'Anfänger');
  assert.ok(Number.isFinite(z.pct));
  assert.deepEqual(RANKS.map(r => r.at), [0, 0.01, 0.05, 0.15, 0.40, 0.85]);
  assert.equal(rankFor(1, 100).index, 1);
  assert.equal(rankFor(10, 100).index, 2);
  assert.equal(rankFor(10, 100).pct, 50);
  assert.equal(rankFor(84, 100).index, 4);
  assert.equal(rankFor(84, 100).pct, 97); // 44/45 = 97.8 → floored, never shows 100 before the rank
  assert.equal(rankFor(85, 100).name, 'Profi');
  assert.equal(rankFor(0.999, 100).pct, 99);
  assert.deepEqual(RANKS.map(r => r.name), ['Anfänger', 'Entdecker', 'Erfahren', 'Fortgeschritten', 'Experte', 'Profi']);
});

test('maxXp', () => {
  const qs = [Q('a', 1), Q('b', 2), Q('c', 3), Q('d', 3, 'missing')];
  assert.equal(maxXp(qs, {}), 3 * (10 + 20 + 30));
  assert.equal(maxXp(qs, { d: {} }), 3 * (10 + 20 + 30 + 30));
});

test('pickRound: only playable from unlocked tiers, no duplicates', () => {
  const qs = [Q('a', 1), Q('b', 1), Q('c', 1, 'missing'), Q('d', 2), Q('e', 1), Q('f', 1)];
  const r = pickRound(qs, {}, {}, lcg(3));
  assert.equal(r.length, 4);
  assert.equal(new Set(r.map(q => q.id)).size, 4);
  assert.ok(!r.some(q => q.id === 'c' || q.id === 'd'));
});

test('pickRound: priority and fill', () => {
  const qs = ['w', 'n', 'u', 'm'].map(id => Q(id, 1));
  const prog = {
    w: { streak: 0, correct: 1, wrong: 1, lastSeen: 1 },
    u: { streak: 1, correct: 1, wrong: 0, lastSeen: 1 },
    m: mastered,
  };
  assert.deepEqual(pickRound(qs, prog, {}, lcg(5)).map(q => q.id), ['w', 'n', 'u', 'm']);
  assert.deepEqual(pickRound(qs, prog, {}, lcg(5), 2).map(q => q.id), ['w', 'n']);
});

test('pickRound: mastered only fill; caps at n; empty', () => {
  const qs = Array.from({ length: 15 }, (_, i) => Q('q' + i, 1));
  assert.equal(pickRound(qs, {}, {}, lcg(1)).length, 10);
  assert.deepEqual(pickRound([Q('m', 1, 'missing')], {}, {}, lcg(1)), []);
  assert.deepEqual(pickRound([], {}, {}, lcg(1)), []);
  const allM = Object.fromEntries(qs.map(q => [q.id, mastered]));
  assert.equal(pickRound(qs, allM, {}, lcg(1)).length, 10);
  const only = [Q('x', 2)];
  assert.equal(pickRound(only, {}, {}, lcg(1)).length, 1, 'tier 1 empty -> tier 2 open');
});

test('buildOptions', () => {
  const q = Q('a', 1);
  const o = buildOptions(q, lcg(9));
  assert.equal(o.length, 4);
  assert.equal(new Set(o).size, 4);
  for (const v of ['A', 'B', 'C', 'D']) assert.ok(o.includes(v));
});
