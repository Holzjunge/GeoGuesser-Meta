# GeoMeta Lern-App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein Bild-Quiz zum GeoGuessr-Meta-Wissen in 11 Kapiteln mit XP/Rängen, Stufen-Freischaltung, eigenen Bild-Uploads, Geräte-übergreifendem Speicher und Export – veröffentlicht als Claude-Artifact.

**Architecture:** Statische Seite ohne Build-Schritt (Vanilla-JS ES-Module), aus Dateien als Artifact veröffentlicht. Reine Lernlogik (`src/logic/`) ist DOM-frei und mit `node --test` getestet. Jeder Speicherzugriff läuft über ein `store`-Objekt mit fester Schnittstelle; `store-claude.js` nutzt die Artifact-Capabilities `db`/`user`/`assets`/`downloads`, `store-local.js` ist Fallback (abgemeldet, lokale Entwicklung, Tests). Inhalte liegen als JSON in `data/`, Bilder in `img/`.

**Tech Stack:** HTML/CSS/JS (ES2022-Module), Node 20+ (`node --test`), Playwright (vorinstalliert) für Smoke-Tests, `sharp` (Bildverkleinerung im Foto-Skript), `flag-icons` (MIT, SVG-Flaggen).

**Spec:** `docs/superpowers/specs/2026-12-14-geometa-lernapp-design.md`

## Global Constraints

- Sprache der Oberfläche: Deutsch.
- Frage-`id`s sind stabil und werden nie umbenannt (Fortschritt hängt daran).
- Ränge in dieser Reihenfolge: Anfänger, Entdecker, Erfahren, Fortgeschritten, Experte, Profi.
- XP: Stufe 1 = 10, Stufe 2 = 20, Stufe 3 = 30; falsch = 0; bereits gemeisterte Frage = halbe XP (abgerundet).
- Gemeistert: `streak >= 3`; falsch setzt `streak = 0`.
- Stufe n+1 frei, wenn ≥ 70 % der spielbaren Fragen der Stufe n im Kapitel gemeistert sind.
- Runde = 10 Fragen (weniger, wenn weniger spielbar), 4 Antworten (richtig + 3 aus `distractors`).
- Keine Plonkit-/Geometas-/Street-View-Bilder im Paket. Fotos nur CC0/CC-BY/CC-BY-SA/Public Domain von Wikimedia Commons, mit `credit`, `license`, `sourceUrl`.
- Unsicheres Meta-Wissen wird weggelassen, nicht geraten.
- Die Seite lädt keine Remote-Bilder/Fetches; alles liegt in den Artifact-Dateien oder kommt aus `assets`.
- Werte aus db/Uploads/Import nur per `textContent` bzw. escaped ins DOM.
- Layout funktioniert ab 360 px Breite; Hell + Dunkel (`data-theme` auf `<html>` sowie `prefers-color-scheme`).
- Ansichten per Hash: `#home`, `#kapitel-<id>`, `#quiz-<id>`, `#fehlend`, `#export`.

## Review Focus

1. **Zwei Geräte / veraltete Daten:** Handy und PC beantworten dieselbe Frage; ein gecachter Snapshot darf nie zum Überschreiben mit Startwerten führen. Erwartet: ein db-Dokument pro Frage, Schreiben nur nach einer Antwort, nie beim Laden. → Test in Task 6 (`store-claude never writes on load`).
2. **Abgemeldet / Capability `null`:** `claude.use("db")` liefert `null` oder hängt >10 s. Erwartet: App läuft mit lokalem Speicher und zeigt Hinweis „Nicht angemeldet – Fortschritt nur auf diesem Gerät“. → Test in Task 7 (`falls back to local store`).
3. **Riesige/exotische Upload-Datei:** 12-MB-Handyfoto, HEIC, PDF. Erwartet: Bild wird auf ≤ 1600 px JPEG verkleinert; nicht dekodierbare Datei → Fehlermeldung, nichts gespeichert. → Test in Task 9.
4. **Dünnes Kapitel:** < 10 spielbare Fragen, alles gemeistert, oder nur gesperrte Stufen. Erwartet: Runde mit den vorhandenen Fragen, nie leer/Endlosschleife; bei 0 spielbaren Fragen Hinweis statt Quiz. → Tests in Task 2.
5. **Kaputte/alte Import-Datei:** Falsches JSON, fremde Datei, `version` unbekannt. Erwartet: Abbruch mit Meldung, bestehender Fortschritt unverändert. → Test in Task 4.

---

## File Structure

```
index.html                 Gerüst, lädt styles.css + src/main.js
styles.css                 gesamtes Styling (hell/dunkel, mobil zuerst)
src/main.js                Start: Daten laden, Store wählen, Router
src/router.js              Hash → View
src/data.js                loadContent(): chapters + questions + countries
src/logic/progress.js      applyAnswer, isMastered
src/logic/tiers.js         unlockedTiers
src/logic/ranks.js         RANKS, maxXp, rankFor
src/logic/round.js         isPlayable, pickRound, buildOptions
src/logic/export.js        buildExport, parseImport
src/store/store-local.js   localStorage-Store (Fallback + Tests)
src/store/store-claude.js  db/user/assets/downloads-Store
src/store/pick-store.js    wählt Store mit 10-s-Timeout
src/ui/dom.js              h(), esc(), Helfer
src/ui/header.js           Rang + Balken
src/ui/home.js             Kapitel-Menü
src/ui/chapter.js          Kapitelansicht (Stufen, Start)
src/ui/quiz.js             Quizrunde + Erklärung + Ergebnis
src/ui/missing.js          Fehlende Bilder + Upload
src/ui/export-view.js      Export/Import
src/ui/resize.js           resizeImage(File) → Blob (Canvas)
data/chapters.json         Kapitelliste (id, title, prompt, order)
data/countries.json        ISO-Code → deutscher Name
data/q/<chapter>.json      Fragen je Kapitel
img/svg/…                  gezeichnete Grafiken
img/flags/…                kopierte flag-icons
img/photos/…               verkleinerte Commons-Fotos
scripts/validate-data.mjs  prüft alle Inhalte (auch als Test genutzt)
scripts/copy-flags.mjs     kopiert benötigte Flaggen aus node_modules
scripts/fetch-photos.mjs   lädt Commons-Fotos + Lizenzdaten
tests/*.test.mjs           node --test
tests/e2e/smoke.mjs        Playwright gegen lokalen Server
```

Frage-Schema (verbindlich für alle Tasks):

```
{ "id": "bollard-pl-1", "chapter": "bollards", "tier": 1,
  "prompt": "Welches Land?",                       // optional, sonst chapter.prompt
  "image": { "kind": "photo"|"svg"|"flag"|"text"|"missing",
             "src": "img/…",                        // photo/svg/flag
             "text": "Szczebrzeszyn",               // text
             "credit": "…", "license": "CC BY-SA 4.0", "sourceUrl": "https://commons…", // photo
             "commons": "File:….jpg" },             // photo, vor fetch-photos
  "missingLabel": "Kamera-Auto Ukraine",            // Pflicht bei missing
  "answer": "PL", "distractors": ["CZ","SK","LT"],
  "explain": "…" }
```

Antworten/Distraktoren sind ISO-3166-Alpha-2-Codes (angezeigt über `countries.json`) oder freier Text (z. B. „Links“); ein Wert gilt als Code, wenn er in `countries.json` steht.

Fortschritt je Frage: `{ streak: number, correct: number, wrong: number, lastSeen: number /* ms */ }`.

---

### Task 1: Projektgerüst, Daten-Loader und Validator

**Files:**
- Create: `package.json`, `.gitignore`, `data/chapters.json`, `data/countries.json`, `data/q/flags.json` (3 Beispiel-Fragen), `src/data.js`, `scripts/validate-data.mjs`, `tests/data.test.mjs`

**Interfaces:**
- Produces: `loadContent(fetchJson: (path)=>Promise<any>) -> Promise<{chapters: Chapter[], questions: Question[], countries: Record<string,string>, byId: Map<string,Question>}>` in `src/data.js`; `validate(content, {fileExists:(p)=>boolean}) -> string[]` (Fehlerliste) exportiert aus `scripts/validate-data.mjs`; `npm test` = `node --test tests/`.

- [ ] **Step 1:** `package.json` (`"type":"module"`, scripts `test`, `validate`, devDeps `sharp`, `flag-icons`), `.gitignore` (`node_modules/`). `data/chapters.json` mit allen 11 Kapiteln aus der Spec: ids `basics, flags, script, domains, camera, bollards, plates, signs, markings, poles, landscape`, je `title` (deutsch), `prompt` (Standardfrage), `order`. `countries.json` mit allen GeoGuessr-Ländern/Territorien.
- [ ] **Step 2: Failing tests** in `tests/data.test.mjs`:
  - `validate passes on repo data` → `validate(load from disk)` gibt `[]`.
  - `validate catches errors` mit Fixtures: doppelte id; `answer` in `distractors`; ≠ 3 distractors; doppelte distractors; tier ∉ {1,2,3}; unbekanntes chapter; unbekannter Ländercode (2 Großbuchstaben, nicht in countries); `missing` ohne `missingLabel`; `photo` ohne `credit|license|sourceUrl`; `src` zeigt auf fehlende Datei; leeres `explain`. Jede Fixture erwartet genau eine passende Meldung, die die id nennt.
- [ ] **Step 3:** Run `npm test` → FAIL.
- [ ] **Step 4:** `loadContent` (lädt `data/chapters.json`, `data/countries.json`, je Kapitel `data/q/<id>.json`, fehlende Kapiteldatei = leere Liste) und `validate` implementieren; `scripts/validate-data.mjs` ist zugleich CLI (`node scripts/validate-data.mjs` → Fehler ausgeben, Exit 1).
- [ ] **Step 5:** `npm install && npm test` → PASS.
- [ ] **Step 6:** Commit `add content loader and validator`.

### Task 2: Lernlogik (Fortschritt, Stufen, Ränge, Runde)

**Files:**
- Create: `src/logic/progress.js`, `src/logic/tiers.js`, `src/logic/ranks.js`, `src/logic/round.js`, `tests/logic.test.mjs`

**Interfaces:**
- Consumes: Question-Schema, Progress-Schema.
- Produces:
  - `isMastered(p?: Progress) -> boolean`
  - `applyAnswer(p: Progress|undefined, q: Question, correct: boolean, now: number) -> {progress: Progress, xp: number}`
  - `isPlayable(q, uploads: Record<qid,any>) -> boolean` (kind ≠ missing oder Upload vorhanden)
  - `unlockedTiers(qs: Question[], prog, uploads) -> Set<1|2|3>`
  - `RANKS: {name:string, at:number}[]` (at = Anteil von maxXp: 0, .05, .15, .35, .6, .9)
  - `maxXp(qs, uploads) -> number` = Σ über spielbare Fragen 3·tierXP
  - `totalXp` wird gespeichert, nicht berechnet: siehe Task 3 (`meta`-Dokument)
  - `rankFor(xp, max) -> {index, name, next: string|null, pct: number /*0..100 bis nächster*/}`
  - `pickRound(qs, prog, uploads, rng: ()=>number, n=10) -> Question[]`
  - `buildOptions(q, rng) -> string[]` (4 Werte, gemischt)
- [ ] **Step 1: Failing tests** (`tests/logic.test.mjs`, rng = deterministischer LCG):
  - `applyAnswer`: neu+richtig tier2 → streak 1, xp 20; 3× richtig → mastered; 4. richtig auf gemeistert tier3 → xp 15; falsch → streak 0, xp 0, wrong+1; lastSeen = now.
  - `unlockedTiers`: ohne Fortschritt {1}; 7/10 Stufe-1 gemeistert → {1,2}; 6/10 → {1}; Kapitel ohne Stufe-1-Fragen → Stufe 2 frei (leere Stufe blockiert nicht); missing-Fragen zählen nicht mit.
  - `rankFor`: 0 → Anfänger, pct 0; xp = max → Profi, next null, pct 100; max = 0 → Anfänger ohne NaN.
  - `pickRound`: nur spielbare Fragen aus freigeschalteten Stufen; Reihenfolge-Priorität falsch-zuletzt > nie gesehen > nicht gemeistert > gemeistert; 4 spielbare → 4 Fragen; 0 spielbare → `[]`; keine Duplikate.
  - `buildOptions`: enthält answer + alle 3 distractors, Länge 4, keine Duplikate.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementieren. In `pickRound` bei Gleichstand innerhalb einer Prioritätsklasse per rng mischen; gemeisterte Fragen nur auffüllen, wenn die anderen Klassen < n ergeben.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `add learning logic`.

### Task 3: Store-Schnittstelle und lokaler Store

**Files:**
- Create: `src/store/store-local.js`, `tests/store-local.test.mjs`

**Interfaces:**
- Produces (jeder Store, alle Methoden async außer Eigenschaften):
  - `kind: "claude"|"local"`, `canUpload: boolean`, `synced: boolean`
  - `loadProgress() -> Record<qid, Progress>`
  - `saveProgress(qid, Progress) -> void`
  - `loadMeta() -> {totalXp:number}` · `saveMeta({totalXp}) -> void`
  - `loadUploads() -> Record<qid, {assetId:string, url:string, contentType:string}>`
  - `upload(qid, blob: Blob) -> {assetId, url, contentType}`
  - `removeUpload(qid) -> void`
  - `readUploadBlob(qid) -> Blob` (für Export)
  - `download(filename, blob) -> void`
  - `createLocalStore(storage = globalThis.localStorage) -> Store`
- [ ] **Step 1: Failing tests** mit Fake-Storage (Map): save/load Progress-Roundtrip; Meta-Roundtrip; Upload speichert als Data-URL, `url` ist nutzbar, removeUpload entfernt; `storage` wirft bei jedem Zugriff → Store funktioniert im Speicher weiter, kein Throw.
- [ ] **Step 2:** FAIL. **Step 3:** Implementieren (Schlüssel-Präfix `geometa:`; `canUpload: true`, `synced: false`; `download` via `URL.createObjectURL` + `<a download>` – nur für lokale Entwicklung).
- [ ] **Step 4:** PASS. **Step 5:** Commit `add local store`.

### Task 4: Export / Import

**Files:**
- Create: `src/logic/export.js`, `tests/export.test.mjs`

**Interfaces:**
- Consumes: Store (Task 3).
- Produces:
  - `buildExport(store, now) -> Promise<Blob>`: JSON `{app:"geometa", version:1, exportedAt: ISO, meta, progress, uploads:[{qid, contentType, data: base64}]}`
  - `parseImport(text) -> {ok:true, data} | {ok:false, error:string}`
  - `applyImport(store, data) -> Promise<{progress:number, uploads:number}>` – führt pro Frage zusammen: höherer `correct+wrong` gewinnt; `totalXp` = max(beide).
- [ ] **Step 1: Failing tests:** Roundtrip local→export→neuer Store→import ergibt gleichen Fortschritt + Uploads; `parseImport("kein json")`, `{app:"x"}`, `version:2` → `ok:false` mit deutscher Meldung; nach fehlgeschlagenem Import ist alter Fortschritt unverändert; Merge-Regel (Store hat neuere Daten zu Frage A, Datei zu B → beide behalten).
- [ ] **Step 2:** FAIL. **Step 3:** Implementieren. **Step 4:** PASS. **Step 5:** Commit `add export and import`.

### Task 5: Oberfläche mit lokalem Store

**Files:**
- Create: `index.html`, `styles.css`, `src/main.js`, `src/router.js`, `src/ui/dom.js`, `src/ui/header.js`, `src/ui/home.js`, `src/ui/chapter.js`, `src/ui/quiz.js`, `src/ui/missing.js`, `src/ui/export-view.js`, `tests/e2e/smoke.mjs`

**Interfaces:**
- Consumes: `loadContent`, Logik (Task 2), Store (Task 3), Export (Task 4).
- Produces: `startApp({store, content}) -> void` in `src/main.js`; `render(view: string)` im Router; `tests/e2e/smoke.mjs` startet `python3 -m http.server` im Repo-Root und fährt Chromium.
- [ ] **Step 1:** Vor dem Gestalten den Abschnitt „Design“ aus `guide(topic:"pages")` des claude-artifacts-Servers lesen und befolgen (viewport-Meta, `<meta name="claude:search">`, Hell/Dunkel, 44-px-Ziele, kein Emoji-Icon). Minimalistisch, Spec-Skizze als Vorlage.
- [ ] **Step 2: Failing e2e** (`node tests/e2e/smoke.mjs`, 360×740 und 1280×800):
  - Startseite zeigt 11 Kapitel, Rang „Anfänger“, keine horizontale Scrollbar (`scrollWidth <= clientWidth`).
  - Kapitel „Flaggen“ → Start → Bild + 4 Buttons; richtige Antwort klicken → Erklärung sichtbar, Kopfzeile-XP > 0; nach Reload bleibt XP (localStorage).
  - `#fehlend` listet missing-Fragen mit `missingLabel`.
  - `#export` hat Export- und Import-Knopf.
  - Keine Konsolenfehler.
- [ ] **Step 3:** FAIL. **Step 4:** Implementieren. Quiz: Antwort → `applyAnswer` → `store.saveProgress` + `saveMeta({totalXp: alt + xp})` → Erklärung (bei Foto mit Credit + Lizenz-Link) → „Weiter“; Ende: richtig/gesamt, XP, Rang-Aufstieg-Hinweis. Kapitelansicht zeigt Stufen 1–3 mit gemeistert/gesamt und bei gesperrten „noch X Fragen in Stufe n meistern“. Start ohne spielbare Fragen → Hinweis statt Quiz.
- [ ] **Step 5:** PASS. **Step 6:** Commit `add app ui`.

### Task 6: Claude-Store (db, user, assets, downloads)

**Files:**
- Create: `src/store/store-claude.js`, `tests/store-claude.test.mjs`

**Interfaces:**
- Consumes: Store-Schnittstelle (Task 3).
- Produces: `createClaudeStore({db, user, assets, downloads}) -> Promise<Store>` (`kind:"claude"`, `synced:true`, `canUpload: assets !== null`).
- [ ] **Step 1:** `describe_capabilities` mit `types:true` für `db`, `user`, `assets`, `downloads` lesen; Pfade festlegen: Fortschritt `data/users/<uid>` (Dokument-id = qid), Meta `data/users/<uid>/lists/meta` (Dokument `main`), Uploads `data/users/<uid>/lists/uploads` (Dokument-id = qid, `{assetId, contentType}`; `url = "/_blob/"+assetId`).
- [ ] **Step 2: Failing tests** gegen einen In-Memory-Fake der db-API (doc/collection/get/set/delete, Snapshots mit `exists`, `data()`, `metadata.fromCache`):
  - `store-claude never writes on load` – `loadProgress/loadMeta/loadUploads` lösen keinen `set` aus, auch wenn alles leer und `fromCache:true`.
  - `saveProgress` schreibt genau ein Dokument `data/users/<uid>/<qid>`.
  - `upload` ruft `assets.upload`, dann `set` auf Upload-Dokument; `removeUpload` löscht Dokument und ruft `assets.delete`.
  - `saveMeta` mit veraltetem Snapshot: liest frisch (`fromCache:false`) und schreibt `max(gelesen, neu)` – damit zwei Geräte sich nicht XP wegnehmen.
- [ ] **Step 3:** FAIL. **Step 4:** Implementieren. **Step 5:** PASS. **Step 6:** Commit `add claude store`.

### Task 7: Store-Auswahl und Hinweise

**Files:**
- Create: `src/store/pick-store.js`, `tests/pick-store.test.mjs`
- Modify: `src/main.js`, `src/ui/header.js`

**Interfaces:**
- Produces: `pickStore({claude?: {use(name)}, timeoutMs=10000, local}) -> Promise<Store>`.
- [ ] **Step 1: Failing tests:** `falls back to local store` wenn `claude` fehlt, `use("db")` → `null`, oder `use` nach `timeoutMs` nicht antwortet (Fake-Timer, timeoutMs 50); sonst Claude-Store.
- [ ] **Step 2:** FAIL. **Step 3:** Implementieren; `main.js` rendert sofort mit lokalem Store-Zustand „lädt…“ und schaltet um, sobald der Claude-Store da ist. Kopfzeile zeigt bei `synced:false` dezent „Nicht angemeldet – Fortschritt nur auf diesem Gerät“. Upload-UI ausgeblendet, wenn `canUpload:false`.
- [ ] **Step 4:** PASS + `node tests/e2e/smoke.mjs` PASS. **Step 5:** Commit `pick store with fallback`.

### Task 8: Bilder-Pipeline (Flaggen, SVG, Fotos)

**Files:**
- Create: `scripts/copy-flags.mjs`, `scripts/fetch-photos.mjs`, `img/flags/*`, `tests/fetch-photos.test.mjs`

**Interfaces:**
- Produces: `copy-flags` kopiert `node_modules/flag-icons/flags/4x3/<code>.svg` → `img/flags/<code>.svg` für jeden Code in `countries.json`. `fetch-photos`: für jede Frage mit `image.kind=="photo"` und `commons` ohne `src` → Commons-API `imageinfo` + `extmetadata`, Lizenz-Whitelist (CC0, Public domain, CC BY *, CC BY-SA *), Download, `sharp` auf 800 px Breite WebP q80 → `img/photos/<qid>.webp`, schreibt `src/credit/license/sourceUrl` zurück in die JSON. Nicht erlaubte Lizenz → Frage auf `kind:"missing"` mit `missingLabel`, Meldung.
- [ ] **Step 1: Failing test** für die reine Funktion `licenseAllowed(shortName) -> boolean` und `toQuestionImage(apiResponse) -> image` (Fixture einer echten Commons-Antwort): `"CC BY-SA 4.0"` ja, `"CC BY-NC 2.0"` nein, `"Public domain"` ja, `"Fair use"` nein; `credit` ohne HTML-Tags.
- [ ] **Step 2:** FAIL → implementieren → PASS.
- [ ] **Step 3:** `node scripts/copy-flags.mjs`; `npm run validate` PASS.
- [ ] **Step 4:** Netzwerk: `get_environment` aufrufen, dann `update_environment` mit `add_allowed_hosts: ["commons.wikimedia.org","upload.wikimedia.org"]` beim Nutzer anfragen (Begründung: freie Fotos für die Quizfragen). Abgelehnt → Fotos bleiben `missing`, weiter mit Task 10.
- [ ] **Step 5:** Commit `add image pipeline and flags`.

### Task 9: Upload eigener Bilder

**Files:**
- Create: `src/ui/resize.js`
- Modify: `src/ui/missing.js`, `src/ui/quiz.js` (Platzhalter mit Upload-Feld), `src/ui/chapter.js` (eigenes Bild über vorhandenes legen/entfernen), `tests/e2e/smoke.mjs`

**Interfaces:**
- Produces: `resizeImage(file: File, maxSide=1600) -> Promise<Blob /* image/jpeg q0.85 */>`; wirft `Error("Bild konnte nicht gelesen werden")` bei nicht dekodierbaren Dateien.
- [ ] **Step 1: Failing e2e:** In `#fehlend` 3000×2000-PNG hochladen → Frage verschwindet aus der Liste, ist im Quiz spielbar, gespeichertes Bild ≤ 1600 px; PDF hochladen → sichtbare Fehlermeldung, Liste unverändert. Menü-Zähler „Fehlende Bilder (n)“ sinkt um 1.
- [ ] **Step 2:** FAIL. **Step 3:** Implementieren (`createImageBitmap` → Canvas → `toBlob`). **Step 4:** PASS. **Step 5:** Commit `add image uploads`.

### Task 10–14: Inhalte

Gemeinsam für jeden Inhalts-Task:
- Nur Wissen eintragen, bei dem du sicher bist; Regionales in `explain` kennzeichnen („nur im Süden“, „Gen-3-Abdeckung“).
- Distraktoren = echte Verwechslungskandidaten desselben Merkmals.
- Stufen: 1 = auffällig/eindeutig, 2 = braucht Detailwissen, 3 = Experten-Details/Varianten.
- Bildwahl pro Frage: `flag` / `text` wo die Sache selbst Text ist; `svg` für zeichenbare Objekte (Poller, Schilder, Markierungen, Masten, Nummernschild-Layouts) – selbst zeichnen nach `img/svg/<chapter>/<qid>.svg`, schlicht, erkennbar, beschriftungsfrei; `photo` mit `commons`-Dateiname nur, wenn du ein konkretes passendes Commons-Bild kennst; sonst `missing` mit sprechendem `missingLabel`.
- Nach `fetch-photos` jedes neue Foto mit dem Read-Tool ansehen; zeigt es das Merkmal nicht eindeutig → `missing`.
- Abschluss je Task: `npm run validate` + `npm test` PASS, Commit `add <kapitel> content`.

- [ ] **Task 10:** `basics` (Fahrseite, Kontinent-Grundlagen), `flags` (alle Länder aus `countries.json`; Stufe 3 = ähnliche Flaggen wie TD/RO, ID/MC, …).
- [ ] **Task 11:** `script` (Alphabete, Sonderzeichen, Sprach-Erkennungswörter), `domains` (ccTLDs, Vorwahlen).
- [ ] **Task 12:** `camera` (Generationen, Auto-Farben, Antennen/Dachträger, Schnorchel, Begleitfahrzeuge, Unschärfen – meist `missing`, da keine freien Bilder; z. B. `missingLabel: "Kamera-Auto Ukraine"`), `plates`.
- [ ] **Task 13:** `bollards`, `signs`, `markings`.
- [ ] **Task 14:** `poles`, `landscape`.
- [ ] Danach: `node scripts/fetch-photos.mjs` (falls Netzwerk frei), Fotos sichten, `npm run validate` PASS, Commit.

### Task 15: Veröffentlichen als Artifact

**Files:** keine neuen; Veröffentlichung aller Laufzeit-Dateien (`index.html`, `styles.css`, `src/**`, `data/**`, `img/**`), ohne `tests/`, `scripts/`, `node_modules/`, `docs/`.

- [ ] **Step 1:** Ränge-Schwellen gegen echten Gesamtumfang prüfen (`maxXp` aller spielbaren Fragen ausgeben); falls Entdecker < 1 Runde entfernt oder Profi unerreichbar, `RANKS.at` anpassen, Test in Task 2 mitziehen.
- [ ] **Step 2:** `publish_files` (neu, `title: "GeoMeta"`, `icon: "globe"`), dann `declare_capabilities` mit `{db:{}, user:{}, assets:{}, downloads:true, ui:{claims:"all"}}` (exakte Form vorher mit `describe_capabilities` prüfen). Mehr als 256 Dateien → in mehreren Republishes.
- [ ] **Step 3:** Mit dem Skill `anthropic-skills:artifact-emulator` einmal öffnen: Startseite bei 360 px, eine Quizrunde, Konsole fehlerfrei.
- [ ] **Step 4:** Artifact-slug in `README.md` notieren (mit kurzer Beschreibung, wie man Inhalte ergänzt und neu veröffentlicht), Commit, `git push -u origin claude/amazing-shannon-xhilf8`.
