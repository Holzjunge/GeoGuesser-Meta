# GeoMeta

Bild-Quiz zum GeoGuessr-Meta-Wissen in 11 Kapiteln (Flaggen, Schrift, Poller,
Nummernschilder …). Pro Runde 10 Fragen mit je 4 Antworten, danach eine
Erklärung. Richtige Antworten bringen XP und Ränge (Anfänger bis Profi); eine
Frage ist gemeistert nach 3 richtigen Antworten in Folge, und ab 70 % gemeisterten
Fragen einer Stufe wird die nächste Stufe frei. Eigene Bilder lassen sich
hochladen, der Fortschritt lässt sich als Datei exportieren und importieren.

Statische Seite ohne Build-Schritt (Vanilla-JS-ES-Module), veröffentlicht als
Claude-Artifact.

## Artifact

- Link: https://claude.ai/artifact/XA7JGMGEYiiew64jegxnB2
- Slug: `f437bc1c-2464-4a88-b276-38709cab20c1`
- Capabilities: `db`, `user`, `assets`, `downloads`, `ui {claims:"all"}`.
  Angemeldet liegt der Fortschritt in `data/users/<id>/` (privat) und ist auf
  Handy und PC gleich; abgemeldet nur im Browser (`localStorage`).

## Inhalte ergänzen

Fragen stehen in `data/q/<kapitel>.json` (ein Array je Kapitel, Kapitel in
`data/chapters.json`, Ländernamen in `data/countries.json`):

```json
{ "id": "bollards-pl-1", "chapter": "bollards", "tier": 1,
  "prompt": "Welches Land?",
  "image": { "kind": "svg", "src": "img/svg/bollards/bollards-pl-1.svg" },
  "answer": "PL", "distractors": ["CZ", "SK", "LT"],
  "explain": "…" }
```

- `id` nie ändern (der Fortschritt hängt daran); nur `a-z`, `0-9`, `-`.
- `tier`: 1, 2 oder 3. `prompt` ist optional (sonst der Text des Kapitels).
- `image.kind`: `flag` / `svg` (mit `src`), `photo` (mit `src`, `credit`,
  `license`, `sourceUrl`; nur CC0/CC BY/CC BY-SA/Public Domain von Wikimedia
  Commons), `text` (mit `text`) oder `missing` (dann `missingLabel` Pflicht;
  das Bild kann in der App hochgeladen werden).
- `answer` und genau 3 `distractors`: ISO-Code aus `countries.json` oder freier Text.
- Unsicheres Meta-Wissen weglassen.

Danach prüfen:

```bash
npm run validate
```

Hilfsskripte: `npm run flags` (Flaggen aus `flag-icons` kopieren),
`npm run photos` (Commons-Fotos laden und verkleinern).

## Tests

```bash
npm install
npm test                          # Unit-Tests (node --test)
node tests/e2e/smoke.mjs          # Smoke-Test im Browser (Playwright)
node tests/e2e/hung-save.mjs      # hängendes Speichern blockiert nichts
```

Lokal ansehen: `python3 -m http.server` im Projektordner, dann
http://localhost:8000 öffnen.

## Neu veröffentlichen

Mit den claude-artifacts-Tools `publish_files` aufrufen, mit
`slug` = `f437bc1c-2464-4a88-b276-38709cab20c1` und `base_version` = aktuelle
Version (aus `get_artifact`). Nur die geänderten Dateien angeben (Patch-Modus),
`as` = Pfad im Repo. Veröffentlicht werden nur `index.html`, `styles.css`,
`src/**`, `data/**` und `img/**`, nie `tests/`, `scripts/`, `node_modules/`,
`docs/`. Höchstens 256 Dateien pro Aufruf. Die Capabilities bleiben erhalten;
eine neue Capability zuerst mit `declare_capabilities` erklären, dann den Code
veröffentlichen, der sie nutzt.
