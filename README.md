# Tarok – Abrechnung für Tarock-Runden

Eine kleine Web-App fürs Handy, mit der eine Tarock-Runde (Königrufen) ihre Spiele einträgt. Die App rechnet automatisch aus, wer wem wie viel zahlt.

Sie läuft komplett im Browser, auch offline, und braucht kein Konto. Alle Daten bleiben auf dem Gerät.

## Funktionen

- **Spieltag mit 4, 5 oder 6 Spielern.** Die App merkt sich den Geber und schlägt vor, wer aussetzt:
  - bei 4 Spielern spielen alle
  - bei 5 setzt der Geber aus
  - bei 6 setzen der Geber und der nächste Geber aus

  Der Vorschlag lässt sich jederzeit ändern.
- **Abrechnung in Euro** (Standard): Ihr rechnet selbst und tragt pro Spiel die Beträge je Spieler ein. Die Summe muss 0 ergeben.
- **Tarif-Rechner als Gegenprobe** (optional, „🧮 Mit Tarif nachrechnen“): Spiel wählen, dann wer, Partner, um wie viel, gewonnen/verloren, Kontra und Prämien. Die App zeigt ihre Rechnung neben eurer Eingabe, ✓ oder ✗. Mit einem Tipp lassen sich die App-Werte übernehmen. Im Spielblatt steht dann „🧮 ✓“ oder „🧮 ≠“, und unter ⚙ → Tarif zeigt der Tarif-Test, wie oft die App richtig lag, samt Liste der Abweichungen.
  - So rechnet der Tarif: Punkte über/unter 35 × Faktor × 2^Kontra = Cent, auf ganze 10 Cent gerundet, ab 5 auf. Kontra verdoppelt also den Faktor (Besserer ×3 → ×6).
  - Standard-Faktoren: Besserer ×3, Dreier ×6, Sa ×6, Solodreier ×12. Fix: Bettler 0,60 €, Piccolo 0,30 €.
  - Alle Stiche (Valat): Besserer 2,40 €, Dreier und Sa 4,80 €, Solodreier 9,60 €. Kontra verdoppelt auch das.
  - Beim Solodreier zählen alle Prämien doppelt (pro Spiel einstellbar).
  - Prämien: Spatz 0,20, Uhu 0,40, Kakadu 0,60, Wildsau 0,80, Fünfer 1,00 €. Still zählen sie die Hälfte, angesagt voll und kontrierbar. Tarok, Honer, Trull, Vier Könige und 8 Geißblätter (je 0,10 €) zählen nur angesagt.
  - Alles ist unter ⚙ → Tarif änderbar.
- **Schnell-Eingabe** (bei „Punkte × Wert“): Spieler wählen, dann Partner (oder „Allein“), Wert und gewonnen/verloren. Die Punkte werden so verteilt:
  - mit Partner (2 gegen 2): Gewinner je +Wert, Verlierer je −Wert
  - allein (1 gegen 3): Spieler ±3 × Wert, die drei Gegner je ∓Wert
- **Freie Eingabe:** Punkte bzw. Euro je Spieler selbst eintragen, jederzeit möglich, auch zum Korrigieren. Gespeichert wird nur, wenn die Summe 0 ergibt. Im Spielblatt zeigt jedes Spiel „Σ 0 ✓“.
- **Heben:** Nebenwetten zwischen zwei Spielern um einen beliebigen Betrag.
- **Getränke-Strichliste** mit Preisen:
  - Summe je Spieler und je Getränk
  - optional „X hat für alle bezahlt“: Dann rechnet die Kassa die Getränke der anderen mit ein.
- **Kassa:**
  - Stand je Spieler und „Wer zahlt wem“ mit möglichst wenigen Überweisungen
  - Verlaufsdiagramm
  - Ergebnis als Text teilen, auch direkt per WhatsApp
- **An ein anderes Handy übergeben:** Geht der Schreiber heim, schickt er den Spieltag in der Kassa als Datei, z. B. per WhatsApp. Auf dem anderen Handy die Datei in der App öffnen (Tab „Spiel“ oder „Archiv“ → „Spieltag-Datei öffnen“) und weiterschreiben. Spieler werden über ihren Namen zugeordnet. Einen abgeschlossenen Spieltag kann man genauso zurückschicken, dann landet er auch im Archiv der anderen.
- **Archiv:** Abgeschlossene Spieltage. Sie lassen sich ansehen, teilen, wieder öffnen oder löschen.
- **Spieler:**
  - Spieler hinzufügen, umbenennen und löschen. Gelöschte Spieler bleiben im Archiv mit ihrem Namen erhalten.
  - Statistik je Spieler: Bilanz, Spieltage, Spiele, Gewinnquote, bester und schlechtester Tag, Verlauf.
- **Mitten im Spieltag** können Spieler dazukommen oder den Tisch verlassen. Ihre bisherigen Ergebnisse bleiben erhalten.
- **Rückgängig** beim Speichern und Löschen.
- **Sicherung:** Herunterladen, teilen oder als Text kopieren, und wieder einspielen.
- **Bildschirm wach halten**, solange ein Spieltag läuft.
- **Hell- und Dunkelmodus.** Die App ist als App installierbar (PWA) und funktioniert offline.

## Genau rechnen

- Alle Geldbeträge werden intern in **ganzen Cent** gerechnet. So entstehen keine Rundungsfehler.
- Jedes Spiel muss die Summe 0 haben. Die Kassa zeigt zur Kontrolle die Summe aller Beträge an, und die muss immer 0,00 € sein.
- Die Rechenlogik steht in `js/calc.js` und ist ohne Oberfläche getestet (`tests/calc.test.js`). Dazu gehört ein Zufallstest mit 500 simulierten Spieltagen.

## Benutzen

### Am Handy (empfohlen)

Öffne die GitHub-Pages-Adresse des Repos im Browser.

- **iPhone (Safari):** Teilen → „Zum Home-Bildschirm“.
- **Android (Chrome):** Menü → „App installieren“.

### Lokal

Die App verwendet JavaScript-Module. Deshalb braucht sie einen kleinen Webserver und lässt sich nicht per Doppelklick öffnen:

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## GitHub Pages einrichten

1. Repo → **Settings** → **Pages**
2. Unter **Build and deployment** bei Source „Deploy from a branch“ wählen, dann Branch `main` und Ordner `/ (root)`.
3. Nach etwa einer Minute ist die App unter `https://<benutzer>.github.io/<repo>/` erreichbar.

**Updates:** Bei einer neuen Version die Konstante `CACHE` in `sw.js` hochzählen. Sonst zeigen installierte Apps unter Umständen noch die alte Version.

## Entwicklung

Es gibt keine Abhängigkeiten und keinen Build-Schritt.

```bash
node --test     # Tests (Node 18+)
```

| Datei | Inhalt |
| --- | --- |
| `js/calc.js` | Rechenlogik (rein, getestet) |
| `js/store.js` | Speichern in `localStorage`, Sicherung, Übernahme der ersten Version |
| `js/app.js` | Oberfläche |
| `css/app.css` | Gestaltung (hell/dunkel) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline-Fähigkeit und Installation |

## Daten

Alles liegt im `localStorage` des Browsers unter dem Schlüssel `tarok-app-v2`. Daten der ersten Version (`tarok-abrechnung-v1`) werden beim ersten Start automatisch übernommen.

Werden die Browserdaten gelöscht, sind auch die Spieldaten weg. Deshalb regelmäßig unter ⚙ → **Sicherung herunterladen**.

## Regeln & Quellen

Abrechnung und Aussetzen beim Königrufen nach [pagat.com – Königrufen](https://www.pagat.com/tarot/koenig.html). Die Regel für 6 Spieler (Geber + nächster Geber setzen aus) ist eine Hausregel dieser Runde.
