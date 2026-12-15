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

test('claude store still returned when assets never resolves', async () => {
  const claude = { use: (name) => (name === 'assets' ? never : claudeWith({ db: fakeDb, user: fakeUser, downloads: {} }).use(name)) };
  const store = await pickStore({ claude, local, auxTimeoutMs: 50 });
  assert.equal(store.kind, 'claude');
  assert.equal(store.canUpload, false);
  assert.equal(store.canDownload, true);
});

test('claude store still returned when downloads never resolves or rejects', async () => {
  const hang = { use: (name) => (name === 'downloads' ? never : claudeWith({ db: fakeDb, user: fakeUser, assets: {} }).use(name)) };
  const s1 = await pickStore({ claude: hang, local, auxTimeoutMs: 50 });
  assert.equal(s1.kind, 'claude');
  assert.equal(s1.canUpload, true);
  assert.equal(s1.canDownload, false);
  const reject = { use: (name) => (name === 'downloads' ? Promise.reject(new Error('no')) : claudeWith({ db: fakeDb, user: fakeUser }).use(name)) };
  const s2 = await pickStore({ claude: reject, local, auxTimeoutMs: 50 });
  assert.equal(s2.kind, 'claude');
  assert.equal(s2.canDownload, false);
});

test('slow assets does not count against the db/user timeout', async () => {
  const slow = (v, ms) => new Promise((r) => setTimeout(() => r(v), ms));
  const claude = { use: (name) => (name === 'assets' || name === 'downloads' ? never : slow({ db: fakeDb, user: fakeUser }[name], 20)) };
  const t0 = Date.now();
  const store = await pickStore({ claude, local, timeoutMs: 200, auxTimeoutMs: 100 });
  assert.equal(store.kind, 'claude');
  assert.ok(Date.now() - t0 < 1000);
});

test('user.id() hanging falls back to local within timeoutMs', async () => {
  const claude = claudeWith({ db: fakeDb, user: { id: () => never } });
  const t0 = Date.now();
  assert.equal(await pickStore({ claude, timeoutMs: 50, auxTimeoutMs: 20, local }), local);
  assert.ok(Date.now() - t0 < 1000);
});

test('fallback on claude.ai hands downloads to the local store', async () => {
  const saved = [];
  const downloads = { save: async (o) => void saved.push(o) };
  const loc = { kind: 'local', useDownloads(d) { this.got = d; } };
  const claude = claudeWith({ db: null, user: fakeUser, downloads });
  assert.equal(await pickStore({ claude, local: loc, auxTimeoutMs: 50 }), loc);
  assert.equal(loc.got, downloads);
});

test('fallback on claude.ai without downloads gives the local store null', async () => {
  const loc = { kind: 'local', got: 'unset', useDownloads(d) { this.got = d; } };
  const claude = { use: (name) => (name === 'downloads' ? never : Promise.resolve(null)) };
  assert.equal(await pickStore({ claude, local: loc, auxTimeoutMs: 50 }), loc);
  assert.equal(loc.got, null);
});
