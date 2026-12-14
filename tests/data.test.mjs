import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, loadFromDisk, diskFileExists } from '../scripts/validate-data.mjs';
import { loadContent } from '../src/data.js';

const countries = { PL: 'Polen', CZ: 'Tschechien', SK: 'Slowakei', LT: 'Litauen', DE: 'Deutschland' };
const chapters = [{ id: 'flags', title: 'Flaggen', prompt: 'Welches Land?', order: 1 }];
const good = () => ({
  id: 'q1', chapter: 'flags', tier: 1,
  image: { kind: 'flag', src: 'img/flags/pl.svg' },
  answer: 'PL', distractors: ['CZ', 'SK', 'LT'], explain: 'Weil.',
});
const run = (questions) =>
  validate({ chapters, questions, countries }, { fileExists: (p) => p !== 'img/missing.svg' });

test('validate passes on repo data', async () => {
  const content = await loadFromDisk();
  assert.deepEqual(validate(content, { fileExists: diskFileExists }), []);
});

test('validate passes on good fixture', () => {
  assert.deepEqual(run([good()]), []);
});

const cases = {
  'duplicate id': [() => [good(), good()], /doppelte id/],
  'answer in distractors': [() => [{ ...good(), distractors: ['PL', 'SK', 'LT'] }], /answer steht in distractors/],
  'wrong distractor count': [() => [{ ...good(), distractors: ['CZ', 'SK'] }], /genau 3 distractors/],
  'duplicate distractors': [() => [{ ...good(), distractors: ['CZ', 'CZ', 'LT'] }], /doppelte distractors/],
  'bad tier': [() => [{ ...good(), tier: 4 }], /Stufe/],
  'unknown chapter': [() => [{ ...good(), chapter: 'nope' }], /unbekanntes Kapitel/],
  'unknown country code': [() => [{ ...good(), distractors: ['CZ', 'SK', 'XX'] }], /unbekannter Ländercode XX/],
  'missing without label': [() => [{ ...good(), image: { kind: 'missing' } }], /missingLabel/],
  'photo without credit': [() => [{ ...good(), image: { kind: 'photo', src: 'img/photos/a.jpg', license: 'CC0', sourceUrl: 'https://x' } }], /credit/],
  'photo without license': [() => [{ ...good(), image: { kind: 'photo', src: 'img/photos/a.jpg', credit: 'A', sourceUrl: 'https://x' } }], /license/],
  'photo without sourceUrl': [() => [{ ...good(), image: { kind: 'photo', src: 'img/photos/a.jpg', credit: 'A', license: 'CC0' } }], /sourceUrl/],
  'src file missing': [() => [{ ...good(), image: { kind: 'svg', src: 'img/missing.svg' } }], /Datei fehlt/],
  'empty explain': [() => [{ ...good(), explain: '  ' }], /explain/],
};
for (const [name, [make, re]] of Object.entries(cases)) {
  test(`validate catches: ${name}`, () => {
    const errors = run(make());
    assert.equal(errors.length, 1, errors.join('\n'));
    assert.match(errors[0], /^q1:/);
    assert.match(errors[0], re);
  });
}

test('loadContent tolerates missing chapter files and builds byId', async () => {
  const files = {
    'data/chapters.json': [{ id: 'b', order: 2 }, { id: 'a', order: 1 }],
    'data/countries.json': { PL: 'Polen' },
    'data/q/a.json': [{ id: 'x' }],
  };
  const content = await loadContent(async (p) => {
    if (!(p in files)) throw Object.assign(new Error('404'), { code: 'NOT_FOUND' });
    return files[p];
  });
  assert.deepEqual(content.chapters.map((c) => c.id), ['a', 'b']);
  assert.equal(content.questions.length, 1);
  assert.equal(content.byId.get('x').id, 'x');
});

test('loadContent rejects on malformed chapter JSON instead of emptying it', async () => {
  const files = {
    'data/chapters.json': [{ id: 'a', order: 1 }],
    'data/countries.json': {},
  };
  await assert.rejects(
    loadContent(async (p) => {
      if (p in files) return files[p];
      return JSON.parse('{ kaputt');
    }),
    SyntaxError,
  );
});
