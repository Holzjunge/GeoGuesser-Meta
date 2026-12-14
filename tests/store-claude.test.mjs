import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeStore } from '../src/store/store-claude.js';

const UID = 'u_test1';
const BASE = `data/users/${UID}`;

// In-memory fake of the db capability, shaped like the runtime types:
// DocumentSnapshot {id, exists, data(), metadata}, QuerySnapshot {docs, size, empty, metadata}.
function fakeDb({ fromCache = false } = {}) {
  const docs = new Map(); // path -> frozen body (the server state)
  const stale = new Map(); // path -> body a cached read returns instead
  const calls = [];
  const segs = (p) => p.split('/');
  const meta = (fc) => ({ fromCache: fc, hasPendingWrites: false });
  const snap = (path, body, fc) => ({
    id: segs(path).at(-1),
    exists: body !== undefined,
    data: () => body,
    metadata: meta(fc),
  });
  const cachedBody = (path) => (stale.has(path) ? stale.get(path) : docs.get(path));
  const docRef = (path) => {
    if (segs(path).length % 2 !== 0) throw new TypeError(`odd segment count: ${path}`);
    return {
      id: segs(path).at(-1),
      path,
      async get() {
        calls.push(['get', path]);
        return fromCache ? snap(path, cachedBody(path), true) : snap(path, docs.get(path), false);
      },
      async set(data) {
        calls.push(['set', path, structuredClone(data)]);
        docs.set(path, Object.freeze(structuredClone(data)));
        stale.delete(path);
      },
      async update() {
        throw new Error('update not expected');
      },
      async delete() {
        calls.push(['delete', path]);
        docs.delete(path);
        stale.delete(path);
      },
      onSnapshot(next) {
        calls.push(['onSnapshot', path]);
        let live = true;
        queueMicrotask(() => {
          if (live && fromCache) next(snap(path, cachedBody(path), true));
          setTimeout(() => live && next(snap(path, docs.get(path), false)), 5);
        });
        return () => { live = false; };
      },
      collection: (sub) => collRef(`${path}/${sub}`),
    };
  };
  const collRef = (path) => {
    if (segs(path).length % 2 !== 1) throw new TypeError(`even segment count: ${path}`);
    return {
      path,
      doc: (id) => docRef(`${path}/${id}`),
      async get() {
        calls.push(['getAll', path]);
        const n = segs(path).length + 1;
        const list = [...docs.keys()]
          .filter((k) => k.startsWith(path + '/') && segs(k).length === n)
          .sort()
          .map((k) => snap(k, docs.get(k), fromCache));
        return { docs: list, size: list.length, empty: list.length === 0, metadata: meta(fromCache) };
      },
    };
  };
  return {
    api: Object.freeze({ doc: docRef, collection: collRef }),
    docs,
    stale,
    calls,
    writes: () => calls.filter(([op]) => op === 'set' || op === 'delete'),
  };
}

const fakeUser = (id = UID) => Object.freeze({ id: async () => id });

function fakeAssets() {
  const store = new Map();
  const calls = [];
  let n = 0;
  return {
    api: Object.freeze({
      async upload(blob) {
        const id = `a${String(++n).padStart(31, '0')}`;
        calls.push(['upload', id]);
        store.set(id, blob);
        return { id, url: `/_blob/${id}`, sizeBytes: blob.size, contentType: blob.type };
      },
      async list() {
        return { assets: [], usage: { files: store.size, bytes: 0, maxFiles: 100, maxBytes: 1e9 } };
      },
      async delete(ref) {
        calls.push(['delete', ref]);
        return { deleted: store.delete(ref) };
      },
    }),
    store,
    calls,
  };
}

function fakeDownloads() {
  const saved = [];
  return {
    api: Object.freeze({
      async save(req) {
        saved.push(req);
        return { status: 'saved' };
      },
    }),
    saved,
  };
}

async function make(opts = {}) {
  const db = fakeDb(opts);
  const assets = fakeAssets();
  const downloads = fakeDownloads();
  const store = await createClaudeStore({
    db: db.api,
    user: fakeUser(),
    assets: opts.noAssets ? null : assets.api,
    downloads: downloads.api,
  });
  return { store, db, assets, downloads };
}

test('store-claude interface flags', async () => {
  const { store } = await make();
  assert.equal(store.kind, 'claude');
  assert.equal(store.synced, true);
  assert.equal(store.canUpload, true);
  const { store: s2 } = await make({ noAssets: true });
  assert.equal(s2.canUpload, false);
});

test('createClaudeStore rejects without a user id', async () => {
  await assert.rejects(
    createClaudeStore({ db: fakeDb().api, user: fakeUser(null), assets: null, downloads: null }),
  );
});

test('store-claude never writes on load', async () => {
  for (const fromCache of [true, false]) {
    const { store, db } = await make({ fromCache });
    assert.deepEqual(await store.loadProgress(), {});
    assert.deepEqual(await store.loadMeta(), { totalXp: 0 });
    assert.deepEqual(await store.loadUploads(), {});
    assert.deepEqual(db.writes(), []);
  }
});

test('saveProgress writes exactly one document data/users/<uid>/<qid>', async () => {
  const { store, db } = await make();
  const p = { streak: 2, correct: 3, wrong: 1, lastSeen: 1700000000000 };
  await store.saveProgress('flags-pl-1', p);
  assert.deepEqual(db.writes(), [['set', `${BASE}/flags-pl-1`, p]]);
  assert.deepEqual(await store.loadProgress(), { 'flags-pl-1': p });
});

test('loadProgress ignores malformed (untrusted) documents', async () => {
  const { store, db } = await make();
  db.docs.set(`${BASE}/good`, { streak: 1, correct: 1, wrong: 0, lastSeen: 5 });
  db.docs.set(`${BASE}/bad`, { streak: '<img>', correct: 1, wrong: 0, lastSeen: 5 });
  db.docs.set(`${BASE}/neg`, { streak: -1, correct: 1, wrong: 0, lastSeen: 5 });
  assert.deepEqual(await store.loadProgress(), {
    good: { streak: 1, correct: 1, wrong: 0, lastSeen: 5 },
  });
});

test('meta lives in data/users/<uid>/lists/meta/main', async () => {
  const { store, db } = await make();
  await store.saveMeta({ totalXp: 40 });
  assert.deepEqual(db.writes(), [['set', `${BASE}/lists/meta/main`, { totalXp: 40 }]]);
  assert.deepEqual(await store.loadMeta(), { totalXp: 40 });
});

test('saveMeta with stale snapshot reads fresh and writes max(read, new)', async () => {
  const { store, db } = await make({ fromCache: true });
  const path = `${BASE}/lists/meta/main`;
  db.docs.set(path, Object.freeze({ totalXp: 500 })); // other device saved 500
  db.stale.set(path, Object.freeze({ totalXp: 100 })); // this device's cache says 100
  assert.deepEqual(await store.loadMeta(), { totalXp: 100 });
  await store.saveMeta({ totalXp: 110 }); // this device: 100 + 10 XP
  assert.equal(db.docs.get(path).totalXp, 500);
  // No write is needed when the fresh value already is the max.
  assert.deepEqual(db.writes(), []);
  await store.saveMeta({ totalXp: 520 });
  assert.deepEqual(db.writes(), [['set', path, { totalXp: 520 }]]);
});

test('saveMeta keeps the larger value when fresh read is lower', async () => {
  const { store, db } = await make();
  db.docs.set(`${BASE}/lists/meta/main`, { totalXp: 30 });
  await store.saveMeta({ totalXp: 70 });
  assert.equal(db.docs.get(`${BASE}/lists/meta/main`).totalXp, 70);
});

test('upload calls assets.upload then sets the upload document', async () => {
  const { store, db, assets } = await make();
  const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' });
  const up = await store.upload('flags-pl-1', blob);
  const [[, assetId]] = assets.calls;
  assert.deepEqual(up, { assetId, url: `/_blob/${assetId}`, contentType: 'image/jpeg' });
  assert.deepEqual(db.writes(), [
    ['set', `${BASE}/lists/uploads/flags-pl-1`, { assetId, contentType: 'image/jpeg' }],
  ]);
  assert.deepEqual(await store.loadUploads(), { 'flags-pl-1': up });
});

test('upload rejects when assets is unavailable', async () => {
  const { store, db } = await make({ noAssets: true });
  await assert.rejects(store.upload('q', new Blob([new Uint8Array([1])], { type: 'image/png' })));
  assert.deepEqual(db.writes(), []);
});

test('loadUploads ignores malformed documents and builds /_blob/ urls', async () => {
  const { store, db } = await make();
  db.docs.set(`${BASE}/lists/uploads/ok`, { assetId: 'abc123', contentType: 'image/png' });
  db.docs.set(`${BASE}/lists/uploads/evil`, { assetId: '../x"><script>', contentType: 'image/png' });
  db.docs.set(`${BASE}/lists/uploads/notype`, { assetId: 'abc124' });
  assert.deepEqual(await store.loadUploads(), {
    ok: { assetId: 'abc123', url: '/_blob/abc123', contentType: 'image/png' },
  });
});

test('removeUpload deletes the document and calls assets.delete', async () => {
  const { store, db, assets } = await make();
  const up = await store.upload('q1', new Blob([new Uint8Array([7])], { type: 'image/png' }));
  db.calls.length = 0;
  await store.removeUpload('q1');
  assert.deepEqual(db.writes(), [['delete', `${BASE}/lists/uploads/q1`]]);
  assert.deepEqual(assets.calls.at(-1), ['delete', up.assetId]);
  assert.deepEqual(await store.loadUploads(), {});
});

test('readUploadBlob fetches /_blob/<id>', async (t) => {
  const { store } = await make();
  const up = await store.upload('q1', new Blob([new Uint8Array([4, 5])], { type: 'image/png' }));
  const seen = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url) => {
    seen.push(url);
    return new Response(new Uint8Array([4, 5]), { status: 200, headers: { 'content-type': 'image/png' } });
  };
  t.after(() => { globalThis.fetch = orig; });
  const blob = await store.readUploadBlob('q1');
  assert.deepEqual(seen, [`/_blob/${up.assetId}`]);
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [4, 5]);
  globalThis.fetch = async () => new Response('nope', { status: 404 });
  await assert.rejects(store.readUploadBlob('q1'));
  await assert.rejects(store.readUploadBlob('missing'));
});

test('download uses downloads.save', async () => {
  const { store, downloads } = await make();
  const blob = new Blob(['{}'], { type: 'application/json' });
  await store.download('geometa-2026-12-14.json', blob);
  assert.deepEqual(downloads.saved, [{ filename: 'geometa-2026-12-14.json', data: blob }]);
});

test('re-upload deletes the previous asset after the new doc is set', async () => {
  const { store, db, assets } = await make();
  const first = await store.upload('q1', new Blob([new Uint8Array([1])], { type: 'image/png' }));
  const second = await store.upload('q1', new Blob([new Uint8Array([2])], { type: 'image/png' }));
  assert.notEqual(first.assetId, second.assetId);
  assert.ok(assets.calls.some(([op, id]) => op === 'delete' && id === first.assetId));
  assert.equal(db.docs.get(`${BASE}/lists/uploads/q1`).assetId, second.assetId);
  assert.equal(second.url, `/_blob/${second.assetId}`);
});

test('re-upload still succeeds when deleting the old asset fails', async (t) => {
  const assets = fakeAssets();
  const warn = t.mock.method(console, 'warn', () => {});
  const failing = { ...assets.api, delete: async () => { throw new Error('boom'); } };
  const db2 = fakeDb();
  const s2 = await createClaudeStore({ db: db2.api, user: fakeUser(), assets: failing, downloads: null });
  await s2.upload('q1', new Blob([new Uint8Array([1])], { type: 'image/png' }));
  const up = await s2.upload('q1', new Blob([new Uint8Array([2])], { type: 'image/png' }));
  assert.equal(db2.docs.get(`${BASE}/lists/uploads/q1`).assetId, up.assetId);
  assert.equal(warn.mock.callCount(), 1);
});

test('addXp with stale cache adds to the fresh server value', async () => {
  const { store, db } = await make({ fromCache: true });
  const path = `${BASE}/lists/meta/main`;
  db.docs.set(path, Object.freeze({ totalXp: 500 }));
  db.stale.set(path, Object.freeze({ totalXp: 100 }));
  assert.deepEqual(await store.addXp(10), { totalXp: 510 });
  assert.deepEqual(db.writes(), [['set', path, { totalXp: 510 }]]);
});

test('addXp starts from 0 and rejects invalid deltas', async () => {
  const { store, db } = await make();
  assert.deepEqual(await store.addXp(20), { totalXp: 20 });
  assert.deepEqual(await store.addXp(5), { totalXp: 25 });
  for (const bad of [-1, NaN, Infinity, '5']) await assert.rejects(store.addXp(bad));
  assert.equal(db.docs.get(`${BASE}/lists/meta/main`).totalXp, 25);
});

test('saveMeta ignores non-finite totalXp', async () => {
  const { store, db } = await make();
  await assert.rejects(store.saveMeta({ totalXp: NaN }));
  assert.deepEqual(db.writes(), []);
});
