import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadContent } from '../src/data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const KINDS = ['photo', 'svg', 'flag', 'text', 'missing'];
const isNonEmpty = (v) => typeof v === 'string' && v.trim() !== '';

export function validate(content, { fileExists }) {
  const errors = [];
  const { chapters, questions, countries } = content;
  const chapterIds = new Set(chapters.map((c) => c.id));
  const seen = new Set();
  const isUnknownCode = (v) => /^[A-Z]{2}$/.test(v) && !(v in countries);

  for (const q of questions) {
    const id = q.id;
    const err = (msg) => errors.push(`${id}: ${msg}`);
    if (!isNonEmpty(id)) { errors.push('Frage ohne id'); continue; }
    if (seen.has(id)) err('doppelte id');
    seen.add(id);
    if (![1, 2, 3].includes(q.tier)) err(`ungültige Stufe (tier) ${q.tier}`);
    if (!chapterIds.has(q.chapter)) err(`unbekanntes Kapitel ${q.chapter}`);
    if (!isNonEmpty(q.explain)) err('leere Erklärung (explain)');
    if (!isNonEmpty(q.answer)) err('leere Antwort (answer)');

    const d = q.distractors;
    if (!Array.isArray(d) || d.length !== 3) {
      err('genau 3 distractors nötig');
    } else {
      if (new Set(d).size !== d.length) err('doppelte distractors');
      if (d.includes(q.answer)) err('answer steht in distractors');
    }
    for (const v of [q.answer, ...(Array.isArray(d) ? d : [])]) {
      if (typeof v === 'string' && isUnknownCode(v)) err(`unbekannter Ländercode ${v}`);
    }

    const img = q.image;
    if (!img || !KINDS.includes(img.kind)) {
      err('ungültiges image.kind');
    } else {
      if (['photo', 'svg', 'flag'].includes(img.kind)) {
        if (!isNonEmpty(img.src)) err('image.src fehlt');
        else if (!fileExists(img.src)) err(`Datei fehlt: ${img.src}`);
      }
      if (img.kind === 'text' && !isNonEmpty(img.text)) err('image.text fehlt');
      if (img.kind === 'missing' && !isNonEmpty(q.missingLabel)) err('missingLabel fehlt');
      if (img.kind === 'photo') {
        for (const k of ['credit', 'license', 'sourceUrl']) {
          if (!isNonEmpty(img[k])) err(`Foto ohne ${k}`);
        }
      }
    }
  }
  return errors;
}

export async function loadFromDisk() {
  const fetchJson = async (p) => {
    let text;
    try {
      text = await readFile(path.join(root, p), 'utf8');
    } catch (err) {
      if (err.code === 'ENOENT') throw Object.assign(new Error(`nicht gefunden: ${p}`), { code: 'NOT_FOUND' });
      throw err;
    }
    return JSON.parse(text);
  };
  return loadContent(fetchJson);
}

export const diskFileExists = (p) => existsSync(path.join(root, p));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const content = await loadFromDisk();
  const errors = validate(content, { fileExists: diskFileExists });
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`OK: ${content.questions.length} Fragen, ${content.chapters.length} Kapitel`);
}
