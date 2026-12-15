import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalStore } from '../src/store/store-local.js';

const fakeStorage = () => {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    _m: m,
  };
};
const throwing = () => {
  const f = () => { throw new Error('denied'); };
  return { getItem: f, setItem: f, removeItem: f };
};

test('progress roundtrip', async () => {
  const s = createLocalStore(fakeStorage());
  assert.equal(s.kind, 'local');
  assert.equal(s.canUpload, true);
  assert.equal(s.synced, false);
  assert.deepEqual(await s.loadProgress(), {});
  const p = { streak: 2, correct: 3, wrong: 1, lastSeen: 5 };
  await s.saveProgress('q1', p);
  assert.deepEqual(await s.loadProgress(), { q1: p });
});

test('meta roundtrip', async () => {
  const s = createLocalStore(fakeStorage());
  assert.deepEqual(await s.loadMeta(), { totalXp: 0 });
  await s.saveMeta({ totalXp: 42 });
  assert.deepEqual(await s.loadMeta(), { totalXp: 42 });
});

test('upload stores data URL, usable url, remove', async () => {
  const s = createLocalStore(fakeStorage());
  const blob = new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' });
  const up = await s.upload('q1', blob);
  assert.equal(up.assetId, 'local-q1');
  assert.equal(up.contentType, 'image/jpeg');
  assert.match(up.url, /^data:image\/jpeg;base64,/);
  assert.deepEqual(await s.loadUploads(), { q1: up });
  const back = await s.readUploadBlob('q1');
  assert.equal(back.type, 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await back.arrayBuffer())], [1, 2, 3, 250]);
  await s.removeUpload('q1');
  assert.deepEqual(await s.loadUploads(), {});
});

test('throwing storage falls back to memory', async () => {
  const s = createLocalStore(throwing());
  await s.saveProgress('q', { streak: 1, correct: 1, wrong: 0, lastSeen: 1 });
  assert.equal((await s.loadProgress()).q.streak, 1);
  await s.saveMeta({ totalXp: 7 });
  assert.equal((await s.loadMeta()).totalXp, 7);
  await s.upload('q', new Blob([new Uint8Array([9])], { type: 'image/png' }));
  assert.ok((await s.loadUploads()).q);
});

test('missing global localStorage does not throw', async () => {
  const s = createLocalStore();
  await s.saveMeta({ totalXp: 1 });
  assert.equal((await s.loadMeta()).totalXp, 1);
});

test('setItem failing (quota) keeps memory as source of truth', async () => {
  const st = fakeStorage();
  st.setItem('geometa:uploads', JSON.stringify({ old: { assetId: 'local-old', url: 'data:image/png;base64,AQ==', contentType: 'image/png' } }));
  st.setItem('geometa:progress', JSON.stringify({ a: { streak: 1, correct: 1, wrong: 0, lastSeen: 1 } }));
  st.setItem = () => { throw new Error('QuotaExceededError'); };
  const s = createLocalStore(st);
  await s.upload('new', new Blob([new Uint8Array([1])], { type: 'image/png' }));
  assert.deepEqual(Object.keys(await s.loadUploads()).sort(), ['new', 'old']);
  await s.readUploadBlob('new');
  await s.removeUpload('old');
  assert.deepEqual(Object.keys(await s.loadUploads()), ['new']);
  await s.saveProgress('b', { streak: 2, correct: 2, wrong: 0, lastSeen: 2 });
  await s.saveProgress('c', { streak: 3, correct: 3, wrong: 0, lastSeen: 3 });
  assert.deepEqual(Object.keys(await s.loadProgress()).sort(), ['a', 'b', 'c']);
});

test('addXp adds to stored meta', async () => {
  const s = createLocalStore(fakeStorage());
  assert.deepEqual(await s.addXp(10), { totalXp: 10 });
  assert.deepEqual(await s.addXp(20), { totalXp: 30 });
  assert.deepEqual(await s.loadMeta(), { totalXp: 30 });
  await assert.rejects(s.addXp(-1));
  await assert.rejects(s.addXp(NaN));
});

test('useDownloads routes download through downloads.save', async () => {
  const s = createLocalStore(fakeStorage());
  const saved = [];
  s.useDownloads({ save: async (o) => void saved.push(o) });
  assert.equal(s.canDownload, true);
  const blob = new Blob(['x'], { type: 'application/json' });
  await s.download('a.json', blob);
  assert.deepEqual(saved, [{ filename: 'a.json', data: blob }]);
});

test('useDownloads(null) disables download', async () => {
  const s = createLocalStore(fakeStorage());
  s.useDownloads(null);
  assert.equal(s.canDownload, false);
  await assert.rejects(s.download('a.json', new Blob(['x'])), /nicht möglich/);
});

test('without downloads, download refuses when window.claude exists', async () => {
  globalThis.claude = { use: async () => null };
  try {
    const s = createLocalStore(fakeStorage());
    await assert.rejects(s.download('a.json', new Blob(['x'])), /nicht möglich/);
  } finally {
    delete globalThis.claude;
  }
});

test('canDownload starts false inside claude.ai, true in dev', () => {
  assert.equal(createLocalStore(fakeStorage()).canDownload, true);
  globalThis.claude = {};
  try {
    assert.equal(createLocalStore(fakeStorage()).canDownload, false);
  } finally {
    delete globalThis.claude;
  }
});
