import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore } from '../src/store/store-local.js';
import { buildExport, parseImport, applyImport } from '../src/logic/export.js';

const fakeStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
};
const p = (correct, wrong, streak = 0) => ({ streak, correct, wrong, lastSeen: 1 });
const png = () => new Blob([new Uint8Array([137, 80, 78, 71, 0, 255, 128])], { type: 'image/png' });

async function filled() {
  const s = createLocalStore(fakeStorage());
  await s.saveProgress('a', p(3, 1, 3));
  await s.saveProgress('b', p(1, 0, 1));
  await s.saveMeta({ totalXp: 70 });
  await s.upload('a', png());
  return s;
}

test('roundtrip local -> export -> new store -> import', async () => {
  const src = await filled();
  const blob = await buildExport(src, new Date('2026-12-14T10:00:00Z'));
  const text = await blob.text();
  const parsed = parseImport(text);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.exportedAt, '2026-12-14T10:00:00.000Z');
  const dst = createLocalStore(fakeStorage());
  const res = await applyImport(dst, parsed.data);
  assert.deepEqual(res, { progress: 2, uploads: 1 });
  assert.deepEqual(await dst.loadProgress(), await src.loadProgress());
  assert.equal((await dst.loadMeta()).totalXp, 70);
  const up = await dst.readUploadBlob('a');
  assert.deepEqual([...new Uint8Array(await up.arrayBuffer())], [137, 80, 78, 71, 0, 255, 128]);
  assert.equal(up.type, 'image/png');
});

test('parseImport rejects bad input with German messages', () => {
  for (const t of ['kein json', '{"app":"x"}', JSON.stringify({ app: 'geometa', version: 2, progress: {}, uploads: [] }), 'null', '[]']) {
    const r = parseImport(t);
    assert.equal(r.ok, false);
    assert.match(r.error, /\S/);
  }
  assert.match(parseImport('kein json').error, /JSON/);
  assert.match(parseImport(JSON.stringify({ app: 'geometa', version: 2, progress: {}, uploads: [] })).error, /Version/);
  const bad = { app: 'geometa', version: 1, meta: { totalXp: 1 }, progress: {}, uploads: [{ qid: 'a' }] };
  assert.equal(parseImport(JSON.stringify(bad)).ok, false);
  assert.equal(parseImport(JSON.stringify({ ...bad, uploads: [], meta: { totalXp: 'x' } })).ok, false);
  assert.equal(parseImport(JSON.stringify({ ...bad, uploads: [], progress: [] })).ok, false);
});

test('failed import leaves existing progress unchanged', async () => {
  const s = await filled();
  const before = await s.loadProgress();
  const r = parseImport('{"app":"geometa","version":1,"progress":5}');
  assert.equal(r.ok, false);
  await assert.rejects(applyImport(s, { app: 'geometa', version: 1, meta: { totalXp: 1 }, progress: { z: p(1, 1) }, uploads: 'kaputt' }));
  assert.deepEqual(await s.loadProgress(), before);
  assert.equal((await s.loadMeta()).totalXp, 70);
});

test('merge keeps the higher correct+wrong per question and max totalXp', async () => {
  const s = createLocalStore(fakeStorage());
  await s.saveProgress('a', p(5, 2, 4));
  await s.saveProgress('c', p(2, 0, 2));
  await s.saveMeta({ totalXp: 100 });
  const data = {
    app: 'geometa', version: 1, exportedAt: 'x', meta: { totalXp: 40 },
    progress: { a: p(1, 0, 1), b: p(4, 1, 3), c: p(2, 0, 9) },
    uploads: [],
  };
  const res = await applyImport(s, data);
  const prog = await s.loadProgress();
  assert.deepEqual(prog.a, p(5, 2, 4));
  assert.deepEqual(prog.b, p(4, 1, 3));
  assert.deepEqual(prog.c, p(2, 0, 2)); // tie: keep existing
  assert.equal(res.progress, 1);
  assert.equal((await s.loadMeta()).totalXp, 100);
});

test('import keeps existing uploads, adds missing ones', async () => {
  const s = createLocalStore(fakeStorage());
  await s.upload('a', new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
  const data = {
    app: 'geometa', version: 1, exportedAt: 'x', meta: { totalXp: 0 }, progress: {},
    uploads: [
      { qid: 'a', contentType: 'image/png', data: btoa('\x02') },
      { qid: 'b', contentType: 'image/png', data: btoa('\x03') },
    ],
  };
  const res = await applyImport(s, data);
  assert.equal(res.uploads, 1);
  assert.equal((await s.readUploadBlob('a')).type, 'image/jpeg');
  assert.equal((await s.readUploadBlob('b')).type, 'image/png');
});

test('export skips an upload whose blob cannot be read', async () => {
  const s = await filled();
  await s.upload('b', png());
  const orig = s.readUploadBlob;
  s.readUploadBlob = async (q) => { if (q === 'a') throw new Error('boom'); return orig(q); };
  const data = JSON.parse(await (await buildExport(s, new Date())).text());
  assert.deepEqual(data.uploads.map((u) => u.qid), ['b']);
});

const base = (over) => ({ app: 'geometa', version: 1, exportedAt: 'x', meta: { totalXp: 500 }, progress: {}, uploads: [], ...over });

test('progress entry missing streak is rejected, store unchanged', async () => {
  const s = await filled();
  const before = await s.loadProgress();
  const data = base({ progress: { z: { correct: 1, wrong: 0, lastSeen: 1 } } });
  assert.equal(parseImport(JSON.stringify(data)).ok, false);
  await assert.rejects(applyImport(s, data));
  assert.deepEqual(await s.loadProgress(), before);
  assert.equal((await s.loadMeta()).totalXp, 70);
});

test('invalid base64 upload aborts import without partial writes', async () => {
  const s = createLocalStore(fakeStorage());
  const data = base({ progress: { z: p(1, 0, 1) }, uploads: [{ qid: 'u', contentType: 'image/png', data: '!!!' }] });
  await assert.rejects(applyImport(s, data));
  assert.deepEqual(await s.loadProgress(), {});
  assert.equal((await s.loadMeta()).totalXp, 0);
  assert.deepEqual(await s.loadUploads(), {});
});

test('duplicate upload qids are counted once', async () => {
  const s = createLocalStore(fakeStorage());
  const u = { qid: 'a', contentType: 'image/png', data: btoa('\x02') };
  const res = await applyImport(s, base({ uploads: [u, u] }));
  assert.equal(res.uploads, 1);
});

test('import rejects progress keys and upload qids outside [a-z0-9-]', async () => {
  for (const key of ['../x', 'A', 'a/b', '', 'a b', '__proto__']) {
    const r1 = parseImport(JSON.stringify(base({ progress: { [key]: p(1, 0, 1) } })));
    assert.equal(r1.ok, false, `progress key ${JSON.stringify(key)}`);
    assert.match(r1.error, /Frage/);
    const r2 = parseImport(JSON.stringify(base({ uploads: [{ qid: key, contentType: 'image/png', data: btoa('\x02') }] })));
    assert.equal(r2.ok, false, `upload qid ${JSON.stringify(key)}`);
  }
  const s = createLocalStore(fakeStorage());
  await assert.rejects(applyImport(s, base({ progress: { 'x/y': p(1, 0, 1) } })));
  assert.deepEqual(await s.loadProgress(), {});
  assert.equal(parseImport(JSON.stringify(base({ progress: { 'flags-de-1': p(1, 0, 1) } }))).ok, true);
});
