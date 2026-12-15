// Chooses the cloud store when the platform serves db + user, else the local store.
// Only db + user (+ its id) decide the choice and count against timeoutMs; assets and
// downloads are optional and each get a short race of their own (default null).
import { createClaudeStore } from './store-claude.js';

// Resolves to the capability, or null when it fails or is not served within ms.
function optional(claude, name, ms) {
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms); });
  const served = (async () => (await claude.use(name)) ?? null)().catch(() => null);
  return Promise.race([served, late]).finally(() => clearTimeout(timer));
}

export async function pickStore({ claude, timeoutMs = 10000, auxTimeoutMs = 2500, local }) {
  if (!claude || typeof claude.use !== 'function') return local;
  const assetsP = optional(claude, 'assets', auxTimeoutMs);
  const downloadsP = optional(claude, 'downloads', auxTimeoutMs);
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('capabilities not served in time')), timeoutMs);
  });
  const attempt = (async () => {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    if (!db || !user) throw new Error('db or user not available');
    const uid = await user.id();
    if (!uid) throw new Error('no user id');
    return { db, uid };
  })();
  attempt.catch(() => {}); // a late failure after the timeout must not go unhandled
  let core;
  try {
    core = await Promise.race([attempt, timeout]);
  } catch (err) {
    console.warn('Using local store:', err?.message ?? err);
    // On claude.ai the local store saves files through downloads, or not at all.
    local.useDownloads?.(await downloadsP);
    return local;
  } finally {
    clearTimeout(timer);
  }
  const [assets, downloads] = await Promise.all([assetsP, downloadsP]);
  return createClaudeStore({ db: core.db, user: { id: async () => core.uid }, assets, downloads });
}
