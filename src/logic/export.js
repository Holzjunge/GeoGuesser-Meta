// Export / import of progress + own uploads as one JSON file.

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64(data) {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const QID = /^[a-z0-9-]+$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function buildExport(store, now = new Date()) {
  const [progress, meta, uploadMap] = await Promise.all([
    store.loadProgress(),
    store.loadMeta(),
    store.loadUploads(),
  ]);
  const uploads = [];
  for (const [qid, u] of Object.entries(uploadMap)) {
    try {
      const blob = await store.readUploadBlob(qid);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      uploads.push({
        qid,
        contentType: blob.type || u.contentType || 'application/octet-stream',
        data: toBase64(bytes),
      });
    } catch {
      /* skip unreadable upload */
    }
  }
  const payload = {
    app: 'geometa',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    meta: { totalXp: meta.totalXp },
    progress,
    uploads,
  };
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

function validate(data) {
  if (!isObj(data) || data.app !== 'geometa') return 'Das ist keine GeoMeta-Exportdatei.';
  if (data.version !== 1) return 'Unbekannte Version der Exportdatei.';
  if (!isObj(data.progress)) return 'Die Datei enthält keinen gültigen Fortschritt.';
  if (!isObj(data.meta) || typeof data.meta.totalXp !== 'number' || !Number.isFinite(data.meta.totalXp)) {
    return 'Die Datei enthält keine gültigen XP-Daten.';
  }
  if (!Array.isArray(data.uploads)) return 'Die Datei enthält keine gültige Bilderliste.';
  const badId = 'Die Datei enthält eine ungültige Fragen-ID.';
  if (!Object.keys(data.progress).every((k) => QID.test(k))) return badId;
  for (const u of data.uploads) {
    if (isObj(u) && typeof u.qid === 'string' && !QID.test(u.qid)) return badId;
    if (!isObj(u) || typeof u.qid !== 'string' || typeof u.contentType !== 'string' || typeof u.data !== 'string') {
      return 'Die Datei enthält ein ungültiges Bild.';
    }
  }
  for (const p of Object.values(data.progress)) {
    const nonNeg = (n) => Number.isInteger(n) && n >= 0;
    if (!isObj(p) || !nonNeg(p.streak) || !nonNeg(p.correct) || !nonNeg(p.wrong) || !Number.isFinite(p.lastSeen)) {
      return 'Die Datei enthält ungültigen Fortschritt.';
    }
  }
  return null;
}

export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Die Datei ist kein gültiges JSON.' };
  }
  const error = validate(data);
  return error ? { ok: false, error } : { ok: true, data };
}

export async function applyImport(store, data) {
  const error = validate(data);
  if (error) throw new Error(error);

  // Decode everything first so a bad upload cannot cause partial writes.
  const seen = new Set();
  const decoded = data.uploads.filter((u) => !seen.has(u.qid) && seen.add(u.qid)).map((u) => {
    let bytes;
    try {
      bytes = fromBase64(u.data);
    } catch {
      throw new Error('Die Datei enthält ein ungültiges Bild.');
    }
    return { qid: u.qid, blob: new Blob([bytes], { type: u.contentType }) };
  });

  const [current, meta, existing] = await Promise.all([
    store.loadProgress(),
    store.loadMeta(),
    store.loadUploads(),
  ]);

  let progress = 0;
  for (const [qid, incoming] of Object.entries(data.progress)) {
    const cur = current[qid];
    if (!cur || incoming.correct + incoming.wrong > cur.correct + cur.wrong) {
      await store.saveProgress(qid, incoming);
      progress++;
    }
  }
  if (data.meta.totalXp > meta.totalXp) await store.saveMeta({ totalXp: data.meta.totalXp });

  let uploads = 0;
  for (const { qid, blob } of decoded) {
    if (existing[qid]) continue;
    await store.upload(qid, blob);
    uploads++;
  }
  return { progress, uploads };
}
