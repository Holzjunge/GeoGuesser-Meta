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
