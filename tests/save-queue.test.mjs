import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveQueue } from '../src/save-queue.js';

const never = () => new Promise(() => {});
// A store whose saveProgress never settles (hung db write).
const hungStore = { saveProgress: never, addXp: async () => {} };

test('saveQueue: runs saves in order and passes results through', async () => {
  const q = createSaveQueue({ saveTimeoutMs: 1000, waitMs: 1000 });
  const order = [];
  const a = q.enqueue(async () => { await new Promise((r) => setTimeout(r, 20)); order.push('a'); return 1; });
  const b = q.enqueue(async () => { order.push('b'); return 2; });
  assert.deepEqual(await Promise.all([a, b]), [1, 2]);
  assert.deepEqual(order, ['a', 'b']);
});

test('saveQueue: a hung save rejects after the save timeout', async () => {
  const q = createSaveQueue({ saveTimeoutMs: 60, waitMs: 20 });
  const t0 = Date.now();
  await assert.rejects(q.enqueue(() => hungStore.saveProgress('x', {})), /Zeitüberschreitung/);
  assert.ok(Date.now() - t0 >= 55, 'not before the timeout');
});

test('saveQueue: settled() (refresh) waits at most waitMs for a hung save', async () => {
  const q = createSaveQueue({ saveTimeoutMs: 500, waitMs: 40 });
  const p = q.enqueue(() => hungStore.saveProgress('x', {}));
  p.catch(() => {});
  const t0 = Date.now();
  await q.settled();
  const dt = Date.now() - t0;
  assert.ok(dt >= 35 && dt < 300, `settled after ${dt} ms`);
  await assert.rejects(p);
});

test('saveQueue: later saves still run after a hung one times out', async () => {
  const q = createSaveQueue({ saveTimeoutMs: 40, waitMs: 1000 });
  q.enqueue(never).catch(() => {});
  assert.equal(await q.enqueue(async () => 'ok'), 'ok');
});

test('saveQueue: settled() resolves as soon as quick saves are done', async () => {
  const q = createSaveQueue({ saveTimeoutMs: 1000, waitMs: 1000 });
  q.enqueue(async () => { throw new Error('boom'); }).catch(() => {});
  const t0 = Date.now();
  await q.settled();
  assert.ok(Date.now() - t0 < 100);
});
