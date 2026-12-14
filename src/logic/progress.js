export function isMastered(p) {
  return !!p && p.streak >= 3;
}

export function applyAnswer(p, q, correct, now) {
  const prev = p ?? { streak: 0, correct: 0, wrong: 0, lastSeen: 0 };
  const progress = {
    streak: correct ? prev.streak + 1 : 0,
    correct: prev.correct + (correct ? 1 : 0),
    wrong: prev.wrong + (correct ? 0 : 1),
    lastSeen: now,
  };
  let xp = 0;
  if (correct) {
    const base = q.tier * 10;
    xp = isMastered(prev) ? Math.floor(base / 2) : base;
  }
  return { progress, xp };
}
