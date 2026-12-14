import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickStore } from '../src/store/pick-store.js';

const local = { kind: 'local', synced: false };
const never = new Promise(() => {});

// Minimal capability fakes: enough for createClaudeStore (db + user id).
const fakeDb = { doc: () => ({}), collection: () => ({}) };
const fakeUser = { id: async () => 'u_1' };
const claudeWith = (map) => ({ use: async (name) => (name in map ? map[name] : null) });

test('falls back to local store when claude is missing', async () => {
  assert.equal(await pickStore({ local }), local);
  assert.equal(await pickStore({ claude: undefined, local }), local);
});

test('falls back to local store when use("db") resolves null', async () => {
  const claude = claudeWith({ db: null, user: fakeUser, assets: {}, downloads: {} });
  assert.equal(await pickStore({ claude, local }), local);
});

test('falls back to local store when use("user") resolves null', async () => {
  const claude = claudeWith({ db: fakeDb, user: null });
  assert.equal(await pickStore({ claude, local }), local);
});

test('falls back to local store when use rejects', async () => {
  const claude = { use: async () => { throw new Error('boom'); } };
  assert.equal(await pickStore({ claude, local }), local);
});

test('falls back to local store when the user has no id', async () => {
  const claude = claudeWith({ db: fakeDb, user: { id: async () => null } });
  assert.equal(await pickStore({ claude, local }), local);
});

test('falls back to local store when use hangs past timeoutMs', async () => {
  const claude = { use: () => never };
  const t0 = Date.now();
  assert.equal(await pickStore({ claude, timeoutMs: 50, local }), local);
  assert.ok(Date.now() - t0 < 1000);
});

test('returns the claude store when db and user are served', async () => {
  const claude = claudeWith({ db: fakeDb, user: fakeUser, assets: null, downloads: null });
  const store = await pickStore({ claude, local });
  assert.equal(store.kind, 'claude');
  assert.equal(store.canUpload, false);
  assert.equal(store.canDownload, false);
});

test('claude store with assets and downloads can upload and download', async () => {
  const claude = claudeWith({ db: fakeDb, user: fakeUser, assets: {}, downloads: {} });
  const store = await pickStore({ claude, local });
  assert.equal(store.canUpload, true);
  assert.equal(store.canDownload, true);
});
