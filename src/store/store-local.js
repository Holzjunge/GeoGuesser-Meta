// localStorage-backed store: fallback when not signed in, local dev, tests.
const PREFIX = 'geometa:';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type || 'application/octet-stream'};base64,${toBase64(bytes)}`;
}

function dataUrlToBlob(url) {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(url);
  if (!m) throw new Error('invalid data URL');
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

export function createLocalStore(storage = defaultStorage()) {
  const mem = new Map(); // source of truth after first read; storage is write-through
  const read = (key) => {
    if (!mem.has(key)) {
      let raw = null;
      try {
        raw = storage ? storage.getItem(PREFIX + key) : null;
      } catch {
        raw = null;
      }
      mem.set(key, raw ?? 'null');
    }
    try {
      return JSON.parse(mem.get(key));
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    const s = JSON.stringify(value);
    mem.set(key, s);
    try {
      storage?.setItem(PREFIX + key, s);
    } catch {
      /* memory copy remains */
    }
  };

  const uploads = () => read('uploads') ?? {};
  let downloads = null; // set by useDownloads when running on claude.ai

  return {
    kind: 'local',
    canUpload: true,
    // Inside claude.ai only the downloads capability can save files (see useDownloads).
    canDownload: !globalThis.claude,
    synced: false,

    // On claude.ai: save files through the downloads capability (null: not possible).
    useDownloads(d) {
      downloads = d ?? null;
      this.canDownload = downloads !== null;
    },

    async loadProgress() {
      return read('progress') ?? {};
    },
    async saveProgress(qid, progress) {
      write('progress', { ...(read('progress') ?? {}), [qid]: progress });
    },
    async loadMeta() {
      return { totalXp: 0, ...(read('meta') ?? {}) };
    },
    async saveMeta(meta) {
      write('meta', { totalXp: meta.totalXp });
    },
    async addXp(delta) {
      if (!Number.isFinite(delta) || delta < 0) throw new Error('invalid xp delta');
      const stored = read('meta')?.totalXp;
      const totalXp = (Number.isFinite(stored) ? stored : 0) + delta;
      write('meta', { totalXp });
      return { totalXp };
    },
    async loadUploads() {
      const out = {};
      for (const [qid, u] of Object.entries(uploads())) {
        out[qid] = { assetId: u.assetId, url: u.url, contentType: u.contentType };
      }
      return out;
    },
    async upload(qid, blob) {
      const entry = {
        assetId: `local-${qid}`,
        url: await blobToDataUrl(blob),
        contentType: blob.type || 'application/octet-stream',
      };
      write('uploads', { ...uploads(), [qid]: entry });
      return { ...entry };
    },
    async removeUpload(qid) {
      const { [qid]: _gone, ...rest } = uploads();
      write('uploads', rest);
    },
    async readUploadBlob(qid) {
      const u = uploads()[qid];
      if (!u) throw new Error(`no upload for ${qid}`);
      return dataUrlToBlob(u.url);
    },
    async download(filename, blob) {
      if (downloads) return downloads.save({ filename, data: blob });
      // The <a download> path is for local dev only; inside claude.ai it does nothing.
      if (!this.canDownload || globalThis.claude) throw new Error('Download ist hier nicht möglich.');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}
