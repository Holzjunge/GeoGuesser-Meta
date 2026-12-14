// Lädt Commons-Fotos für Fragen mit image.kind "photo" + commons, ohne src.
// Aufruf: npm run photos
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UA = "GeoMetaLearnApp/1.0 (educational quiz; contact via repository)";
const API = "https://commons.wikimedia.org/w/api.php";

export function licenseAllowed(shortName) {
  if (typeof shortName !== "string") return false;
  const s = shortName.trim();
  return /^(CC0(\s.*)?|Public domain|PD(\s.*)?|CC BY(-SA)?(\s[\d.]+)?)$/i.test(s);
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function plainText(html) {
  return String(html ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

// Nur dieser Fehler führt dazu, dass eine Frage auf "missing" herabgestuft wird.
export class RejectedError extends Error {}

function info(apiResponse) {
  const page = Object.values(apiResponse?.query?.pages ?? {})[0];
  const ii = page?.imageinfo?.[0];
  if (page && "missing" in page) throw new RejectedError(`Datei fehlt auf Commons: ${page.title}`);
  if (!ii) throw new Error(`Keine imageinfo für ${page?.title ?? "unbekannte Datei"}`);
  return ii;
}

export function thumbUrl(apiResponse) {
  const ii = info(apiResponse);
  return ii.thumburl || ii.url;
}

// Gibt das image-Objekt (ohne src) zurück; wirft bei nicht erlaubter Lizenz.
export function toQuestionImage(apiResponse) {
  const ii = info(apiResponse);
  const meta = ii.extmetadata ?? {};
  const license = plainText(meta.LicenseShortName?.value);
  if (!licenseAllowed(license)) throw new RejectedError(`Lizenz nicht erlaubt: ${license || "(keine)"}`);
  return {
    kind: "photo",
    credit: plainText(meta.Artist?.value) || "Unbekannt",
    license,
    sourceUrl: String(ii.descriptionurl).replace(/^http:/, "https:"),
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(fetchFn, url, wait) {
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    let delay = 5000 * (attempt + 1);
    try {
      const res = await fetchFn(url, { headers: { "User-Agent": UA } });
      if (res.ok) return res;
      if (res.status !== 429 && res.status !== 503) throw Object.assign(new Error(`HTTP ${res.status} für ${url}`), { fatal: true });
      const ra = Number(res.headers?.get?.("retry-after"));
      if (Number.isFinite(ra) && ra > 0) delay = Math.min(ra, 120) * 1000;
      lastErr = new Error(`HTTP ${res.status} (zu viele Anfragen): ${url}`);
    } catch (e) {
      if (e.fatal) throw e;
      lastErr = e;
    }
    if (attempt < 3) await wait(delay);
  }
  throw lastErr;
}

// Eine Frage pro Zeile, damit das Layout stabil und diff-freundlich bleibt.
export function formatQuestions(questions) {
  return "[\n" + questions.map((q) => "  " + JSON.stringify(q)).join(",\n") + "\n]\n";
}

export async function main({ fetchFn = fetch, root = ROOT, wait = sleep, sharpFn, log = console } = {}) {
  sharpFn ??= (await import("sharp")).default;
  const dir = path.join(root, "data", "q");
  let done = 0, missing = 0, retry = 0;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const fp = path.join(dir, file);
    const questions = JSON.parse(readFileSync(fp, "utf8"));
    let changed = false;
    for (const q of questions) {
      const im = q.image;
      if (!im || im.kind !== "photo" || !im.commons || im.src) continue;
      try {
        const url = `${API}?action=query&format=json&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=800&titles=${encodeURIComponent(im.commons)}`;
        const api = await (await get(fetchFn, url, wait)).json();
        const meta = toQuestionImage(api);
        const buf = Buffer.from(await (await get(fetchFn, thumbUrl(api), wait)).arrayBuffer());
        mkdirSync(path.join(root, "img", "photos"), { recursive: true });
        await sharpFn(buf).resize({ width: 800, withoutEnlargement: true }).webp({ quality: 80 })
          .toFile(path.join(root, "img", "photos", `${q.id}.webp`));
        q.image = { ...meta, src: `img/photos/${q.id}.webp`, commons: im.commons };
        done++;
        changed = true;
      } catch (e) {
        if (e instanceof RejectedError) {
          log.warn(`${q.id}: ${e.message} -> missing`);
          q.image = { kind: "missing" };
          q.missingLabel = q.missingLabel || im.commons.replace(/^File:/, "");
          missing++;
          changed = true;
        } else {
          log.warn(`${q.id}: ${e.message} -> später erneut versuchen`);
          retry++;
        }
      }
      await wait(300);
    }
    if (changed) writeFileSync(fp, formatQuestions(questions));
  }
  log.log(`Fotos geladen: ${done}, als missing markiert: ${missing}, später erneut versuchen: ${retry}`);
  return { done, missing, retry };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
