# GeoMeta – Lern-App für GeoGuessr-Meta-Wissen (Design)

Stand: 2026-12-14 · Status: Entwurf zur Freigabe

## Wozu

Der Nutzer will in echten GeoGuessr-Runden schneller und sicherer erkennen, wo er ist.
Dafür lernt er Meta-Wissen (Poller, Schrift, Kamera-Auto, Nummernschilder …) per Bild-Quiz.
Fortschritt soll sichtbar sein: ein Rang von „Anfänger“ bis „Profi“.
Gelernt wird auf Handy **und** PC, mit demselben Stand.

## Ziele

- Bild-Quiz pro Kapitel; richtige Antworten bringen Punkte (XP), XP ergeben den Rang.
- Möglichst vollständiges Meta-Wissen in klar getrennten Kapiteln.
- Minimalistisches, ordentliches Menü; Rang + Fortschrittsbalken oben.
- Fehlende Bilder sind sichtbar markiert und vom Nutzer per Upload ergänzbar.
- Gleicher Stand (Fortschritt + Uploads) auf Handy und PC.
- Export von Fortschritt und eigenen Bildern als Datei (für späteren Umzug).

## Nicht-Ziele

- Kein Mehrspieler, keine Ranglisten mit anderen.
- Keine Karte zum Anklicken (Antwort = Auswahl aus 4).
- Kein eigener Server / eigenes Login (siehe Ansätze).
- Keine automatische Aktualisierung, wenn Google neue Abdeckung bringt – Inhalte pflegt Claude/der Nutzer.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es „läuft“)

- Falsches Meta-Wissen. Lieber eine Frage weglassen als eine unsichere Behauptung lehren.
- Urheberrechtlich geschützte Bilder (Plonkit-, Geometas-, Street-View-Screenshots) im ausgelieferten Paket.
  Uploads des Nutzers für den Eigengebrauch sind seine Sache.
- Ein Quiz, das man durch Ausschlussverfahren statt durch Wissen besteht (z. B. 3 offensichtlich falsche Kontinente als Distraktoren).
- Unübersichtliches Menü.

## Ansätze (erwogen)

1. **Claude-Artifact mit eingebautem Speicher (`db` + `assets`)** – **gewählt.**
   Läuft auf claude.ai im Browser/in der Claude-App auf Handy und PC, Login = Claude-Konto, keine Kosten, kein Server.
   Nachteil: nur innerhalb von claude.ai nutzbar.
2. Eigene Web-App + Supabase + GitHub Pages: unabhängig, aber Konto, Zugangsdaten, Login-Bau, Wartung.
3. Lovable: verbraucht Guthaben, weniger Kontrolle über Inhalte.

Nutzer hat Weg 1 gewählt, mit der Bedingung, dass ein späterer Wechsel auf Weg 2 möglich bleibt:
- Inhalte liegen als Datendateien im Repo.
- Speicherzugriff ist in **einem** austauschbaren Modul gekapselt (`store`), Rest der App kennt nur dessen Schnittstelle.
- Export-Knopf (Fortschritt + eigene Bilder), Import in jeder späteren Version.

## Inhalte

### Kapitel (Vorschlag, Reihenfolge = Menü)

1. Fahrseite & Grundlagen (Links-/Rechtsverkehr, Kontinent-Hinweise)
2. Flaggen
3. Schrift & Sprache (Alphabete, Sonderzeichen, typische Wörter)
4. Domains & Vorwahlen (ccTLDs auf Schildern, Telefonvorwahlen)
5. Kamera & Google-Auto (Generationen, Auto-Farbe, Antenne/Dachträger, Schnorchel, Unschärfe, Begleitfahrzeug)
6. Poller
7. Nummernschilder
8. Verkehrsschilder (Stopp, Vorfahrt, Ortsschilder, Richtungsschilder, Warnschilder)
9. Fahrbahnmarkierungen (Mittel-/Randlinien, Farben)
10. Strommasten & Pfähle
11. Landschaft, Boden & Architektur (Erdfarbe, Vegetation, typische Bauweisen)

Umfang: alle offiziell in GeoGuessr abgedeckten Länder, so weit sicheres Wissen vorhanden ist.
Wo Wissen nur regional gilt (z. B. ein Poller in einem Teil eines Landes), steht das in der Erklärung.

### Frage-Datenmodell (je Kapitel eine Datei, z. B. `data/bollards.json`)

```
{ id: "bollard-pl-1",          // stabil, nie umbenennen (Fortschritt hängt daran)
  chapter: "bollards",
  tier: 1 | 2 | 3,              // leicht / mittel / schwer
  prompt: "Welches Land?",      // optional, Standard je Kapitel
  image: { kind: "photo"|"svg"|"text"|"missing", src, credit, license, sourceUrl },
  missingLabel: "Kamera-Auto Ukraine",   // bei kind=missing
  answer: "PL",                 // ISO-Code oder Text
  distractors: ["CZ","SK","LT"],// plausible Verwechsler, nicht zufällig
  explain: "Polen: weißer Poller, rotes Band …; ähnlich: Tschechien (…)" }
```

### Bilder

Drei Quellen, je Frage eine:
- **Foto**: frei lizenziert (Wikimedia Commons, CC0/CC-BY/CC-BY-SA), Quelle + Lizenz + Urheber pro Bild gespeichert und in der Erklärung angezeigt. Wird **mit der App ausgeliefert** (die Seite darf keine fremden Bilder nachladen). Verkleinert auf ~800 px, WebP/JPEG.
- **Grafik (SVG)**: von Claude gezeichnet, wo es kein gutes freies Foto gibt (Poller, Schilder, Markierungen, Masten). Flaggen aus `flag-icons` (MIT).
- **Text**: für Schrift/Sprache/Domains, wo der Text selbst die Frage ist.
- **Fehlt**: sichtbarer Platzhalter „Fehlt: <missingLabel>“ + Upload-Feld.

Fragen ohne Bild kommen nicht ins Quiz, außer sie sind als Textfrage sinnvoll.

### Eigene Uploads

- Upload-Feld beim Platzhalter und in der Übersicht „Fehlende Bilder“ (mit Zähler im Menü).
- Hochgeladenes Bild ersetzt den Platzhalter für diese Frage; ab dann ist die Frage im Quiz.
- Nutzer kann ein eigenes Bild auch über ein vorhandenes Foto/eine Grafik legen und wieder entfernen.
- Bilder werden vor dem Upload clientseitig auf max. ~1600 px verkleinert.

## Lernen & Fortschritt

### Quiz-Ablauf

- Kapitel wählen → Runde mit 10 Fragen.
- Bild + 4 Antworten (richtige + 3 Distraktoren aus `distractors`, Reihenfolge gemischt).
- Nach der Antwort: richtig/falsch, die richtige Antwort, Erklärung, ggf. Bildquelle. „Weiter“.
- Ende der Runde: Ergebnis, gewonnene XP, ggf. Rang-Aufstieg.

### Wiederholung

- Pro Frage gespeichert: Anzahl richtig in Folge (`streak`), zuletzt gesehen.
- Eine Frage gilt als **gemeistert** bei `streak ≥ 3`. Falsch → `streak = 0`.
- Auswahl einer Runde bevorzugt: falsch beantwortete > noch nie gesehene > nicht gemeisterte > gemeisterte (selten zur Auffrischung).

### Schwierigkeit („Mischung“, vom Nutzer gewählt)

- Alle Kapitel sind von Anfang an offen.
- Innerhalb eines Kapitels: Stufe 2 wird freigeschaltet, wenn ≥ 70 % der Stufe-1-Fragen gemeistert sind; Stufe 3 analog bei Stufe 2.
- Kapitelansicht zeigt gesperrte Stufen mit Hinweis, was fehlt.

### XP & Ränge

- Richtige Antwort: Stufe 1 = 10 XP, Stufe 2 = 20 XP, Stufe 3 = 30 XP. Falsch: 0 XP, kein Abzug.
- XP für eine bereits gemeisterte Frage: halbiert (damit Farmen leichter Fragen nicht reicht).
- Ränge (Schwellen sind Vorschlag des Builders, an Gesamtumfang anpassen, sodass „Profi“ ≈ alle Fragen gemeistert):
  Anfänger → Entdecker → Erfahren → Fortgeschritten → Experte → Profi.
- Kopfzeile: Rangname + Balken bis zum nächsten Rang (%).
- Pro Kapitel im Menü: Balken „gemeistert / gesamt“.

## Oberfläche

```
┌──────────────────────────────────────┐
│ GeoMeta           Erfahren  ▓▓▓▓░░ 62% │
├──────────────────────────────────────┤
│ Schrift & Sprache        ▓▓▓░░  12/40 │
│ Flaggen                  ▓▓▓▓▓  50/50 │
│ Poller                   ▓░░░░   4/30 │
│ …                                      │
├──────────────────────────────────────┤
│ Fehlende Bilder (23)   ·   Export      │
└──────────────────────────────────────┘
```

- Minimalistisch, ordentlich, handytauglich zuerst (360 px), PC zweitrangig aber sauber.
- Hell- und Dunkelmodus (folgt claude.ai).
- Ansichten über `#hash`: `#home`, `#kapitel-<id>`, `#quiz-<id>`, `#fehlend`, `#export`.

## Technik (entschieden)

- Claude-Artifact, aus Dateien veröffentlicht (`index.html` + `app.js` + `data/*.json` + `img/…`).
- Capabilities: `db` (Fortschritt pro Nutzer unter `data/users/<id>/…`), `user` (für die ID), `assets` (Uploads), `downloads` (Export-Datei).
- `store`-Modul mit Schnittstelle: `loadProgress()`, `saveAnswer(qid, correct)`, `listUploads()`, `upload(qid, blob)`, `removeUpload(qid)`, `exportAll()`, `importAll(file)`.
  Eine Dokument-Zeile pro Frage (nicht ein großes Dokument), damit Handy und PC sich nicht überschreiben.
- Export: eine Datei mit Fortschritt (JSON) + eigenen Bildern (als ZIP oder JSON mit Base64; Builder entscheidet).
- Quellcode + Inhalte im Repo `holzjunge/geoguesser-meta`, Branch `claude/amazing-shannon-xhilf8`.

## Bekannte Einschränkungen

- Die Artifact-Seite kann keine fremden Bilder laden → Fotos müssen beim Bauen heruntergeladen und mitveröffentlicht werden.
- Wikimedia ist in der aktuellen Bau-Umgebung gesperrt → vor dem Foto-Teil Netzwerkfreigabe für `commons.wikimedia.org` und `upload.wikimedia.org` beim Nutzer anfragen.
  Ohne Freigabe: nur Grafiken + Platzhalter, Fotos später.
- Inhalte stammen aus Claudes Wissen (Stand 2026); Meta ändert sich mit neuer Abdeckung.

## Dem Builder überlassen

- Genaue Rang-Schwellen, Farben, Schrift, Animationen.
- Welche Fragen als Foto, Grafik oder Platzhalter starten.
- Export-Dateiformat im Detail.
- Reihenfolge des Befüllens der Kapitel.
