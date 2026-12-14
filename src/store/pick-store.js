// Chooses the cloud store when the platform serves db + user, else the local store.
import { createClaudeStore } from './store-claude.js';

export async function pickStore({ claude, timeoutMs = 10000, local }) {
  if (!claude || typeof claude.use !== 'function') return local;
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('capabilities not served in time')), timeoutMs);
  });
  const attempt = (async () => {
    const [db, user, assets, downloads] = await Promise.all(
      ['db', 'user', 'assets', 'downloads'].map((name) => claude.use(name)),
    );
    if (!db || !user) throw new Error('db or user not available');
    return createClaudeStore({ db, user, assets, downloads });
  })();
  attempt.catch(() => {}); // a late failure after the timeout must not go unhandled
  try {
    return await Promise.race([attempt, timeout]);
  } catch (err) {
    console.warn('Using local store:', err?.message ?? err);
    return local;
  } finally {
    clearTimeout(timer);
  }
}
