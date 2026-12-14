// Kopiert Flaggen aus flag-icons nach img/flags/<code>.svg. Aufruf: npm run flags
import { readFileSync, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const countries = JSON.parse(readFileSync(path.join(ROOT, "data", "countries.json"), "utf8"));
const outDir = path.join(ROOT, "img", "flags");
mkdirSync(outDir, { recursive: true });

const copied = [], missing = [];
for (const code of Object.keys(countries)) {
  const name = code.toLowerCase();
  const src = path.join(ROOT, "node_modules", "flag-icons", "flags", "4x3", `${name}.svg`);
  if (existsSync(src)) { copyFileSync(src, path.join(outDir, `${name}.svg`)); copied.push(name); }
  else missing.push(code);
}
console.log(`Flaggen kopiert: ${copied.length}`);
if (missing.length) console.log(`Ohne Flaggendatei: ${missing.join(", ")}`);
