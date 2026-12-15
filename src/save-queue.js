// Serialized answer saves with time limits, so one hung write cannot block the app.
// enqueue(fn): runs fn after earlier saves; rejects if fn has not settled after saveTimeoutMs.
// settled(): resolves when pending saves are done, or after waitMs at the latest.
export function createSaveQueue({ saveTimeoutMs = 15000, waitMs = 3000 } = {}) {
  let chain = Promise.resolve();

  function withTimeout(promise, ms, message) {
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
  }

  return {
    enqueue(fn) {
      const p = chain.then(() =>
        withTimeout(Promise.resolve().then(fn), saveTimeoutMs, 'Zeitüberschreitung beim Speichern'),
      );
      chain = p.catch(() => {});
      return p;
    },
    settled() {
      let timer;
      const limit = new Promise((resolve) => {
        timer = setTimeout(resolve, waitMs);
      });
      return Promise.race([chain, limit]).finally(() => clearTimeout(timer));
    },
  };
}
