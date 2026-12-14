// Store backed by the artifact capabilities db/user/assets/downloads.
// Layout (all private to the viewer under data/users/<uid>/):
//   progress  data/users/<uid>/<qid>                  {streak, correct, wrong, lastSeen}
//   meta      data/users/<uid>/lists/meta/main        {totalXp}
//   uploads   data/users/<uid>/lists/uploads/<qid>    {assetId, contentType}
// Loading never writes. Values read from db are untrusted and validated.
const FRESH_TIMEOUT_MS = 10000;
const ASSET_ID = /^[A-Za-z0-9_-]{1,128}$/;

const isCount = (v) => Number.isFinite(v) && v >= 0;

function cleanProgress(d) {
  if (!d || ![d.streak, d.correct, d.wrong, d.lastSeen].every(isCount)) return null;
  return { streak: d.streak, correct: d.correct, wrong: d.wrong, lastSeen: d.lastSeen };
}

function cleanUpload(d) {
  if (!d || typeof d.assetId !== 'string' || !ASSET_ID.test(d.assetId)) return null;
  if (typeof d.contentType !== 'string' || !d.contentType) return null;
  return { assetId: d.assetId, url: `/_blob/${d.assetId}`, contentType: d.contentType };
}

// A snapshot confirmed by the store (fromCache false): get() first, and if that
// came from cache wait for the listener's definitive snapshot.
async function freshSnapshot(ref) {
  const first = await ref.get();
  if (!first.metadata?.fromCache) return first;
  return new Promise((resolve, reject) => {
    let unsub = null;
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (unsub) unsub();
      fn(value);
    };
    const timer = setTimeout(
      () => finish(reject, new Error('db did not confirm the current value in time')),
      FRESH_TIMEOUT_MS,
    );
    unsub = ref.onSnapshot(
      (snap) => { if (!snap.metadata?.fromCache) finish(resolve, snap); },
      (err) => finish(reject, err),
    );
    if (done) unsub();
  });
}

export async function createClaudeStore({ db, user, assets, downloads }) {
  const uid = await user?.id();
  if (!db || !uid) throw new Error('claude store needs db and a user id');

  const base = `data/users/${uid}`;
  const progressCol = db.collection(base);
  const metaDoc = db.doc(`${base}/lists/meta/main`);
  const uploadsCol = db.collection(`${base}/lists/uploads`);

  const readUpload = async (qid) => {
    const snap = await uploadsCol.doc(qid).get();
    return snap.exists ? cleanUpload(snap.data()) : null;
  };

  return {
    kind: 'claude',
    canUpload: assets !== null && assets !== undefined,
    canDownload: downloads !== null && downloads !== undefined,
    synced: true,

    async loadProgress() {
      const snap = await progressCol.get();
      const out = {};
      for (const d of snap.docs) {
        const p = d.exists ? cleanProgress(d.data()) : null;
        if (p) out[d.id] = p;
      }
      return out;
    },
    async saveProgress(qid, p) {
      await progressCol.doc(qid).set({
        streak: p.streak,
        correct: p.correct,
        wrong: p.wrong,
        lastSeen: p.lastSeen,
      });
    },
    async loadMeta() {
      const snap = await metaDoc.get();
      const xp = snap.exists ? snap.data()?.totalXp : 0;
      return { totalXp: isCount(xp) ? xp : 0 };
    },
    // Two devices may each add XP to a stale total; never lower the stored value.
    async saveMeta({ totalXp }) {
      if (!isCount(totalXp)) throw new Error('invalid totalXp');
      const snap = await freshSnapshot(metaDoc);
      const stored = snap.exists ? snap.data()?.totalXp : undefined;
      const current = isCount(stored) ? stored : null;
      const next = Math.max(current ?? 0, totalXp);
      if (next === current) return;
      await metaDoc.set({ totalXp: next });
    },
    // Additive across devices: adds to the value the store confirms, not a cached one.
    async addXp(delta) {
      if (!isCount(delta)) throw new Error('invalid xp delta');
      const snap = await freshSnapshot(metaDoc);
      const stored = snap.exists ? snap.data()?.totalXp : undefined;
      const totalXp = (isCount(stored) ? stored : 0) + delta;
      await metaDoc.set({ totalXp });
      return { totalXp };
    },
    async loadUploads() {
      const snap = await uploadsCol.get();
      const out = {};
      for (const d of snap.docs) {
        const u = d.exists ? cleanUpload(d.data()) : null;
        if (u) out[d.id] = u;
      }
      return out;
    },
    async upload(qid, blob) {
      if (!assets) throw new Error('Hochladen ist hier nicht möglich.');
      const prev = await readUpload(qid);
      const r = await assets.upload(blob);
      const u = cleanUpload({ assetId: r.id, contentType: r.contentType });
      if (!u) throw new Error('unexpected asset id');
      await uploadsCol.doc(qid).set({ assetId: u.assetId, contentType: u.contentType });
      if (prev && prev.assetId !== u.assetId) {
        try {
          await assets.delete(prev.assetId);
        } catch (err) {
          console.warn('could not delete replaced asset', err);
        }
      }
      return u;
    },
    async removeUpload(qid) {
      const u = await readUpload(qid);
      await uploadsCol.doc(qid).delete();
      if (u && assets) await assets.delete(u.assetId);
    },
    async readUploadBlob(qid) {
      const u = await readUpload(qid);
      if (!u) throw new Error(`no upload for ${qid}`);
      const res = await fetch(u.url);
      if (!res.ok) throw new Error(`upload ${qid} not readable (${res.status})`);
      const blob = await res.blob();
      return blob.type ? blob : new Blob([blob], { type: u.contentType });
    },
    async download(filename, blob) {
      if (!downloads) throw new Error('Download ist hier nicht möglich.');
      await downloads.save({ filename, data: blob });
    },
  };
}
