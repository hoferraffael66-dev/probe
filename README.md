# Rift Counter – League of Legends Counter & Build Helfer (Desktop)

Desktop-App für Windows (Electron) und Webseite im Stil von u.gg – alles auf **einer Seite**:

- **Champ-Select eingeben:** deine Lane, die Picks deines Teams (mit Lane) und die 5 Gegner.
- **Was euer Team braucht:** z. B. Tank/Frontline, Engage, AP-Schaden, Assassine, Schutz (Peel), Prozent-Schaden gegen Tanks.
- **Was du picken solltest:** Vorschläge für deine Lane – passend gegen das ganze Gegnerteam **und** zu dem, was deinem Team fehlt. Mit eigenem **Champion-Pool** (z. B. Lee Sin, Vi), der zuerst bewertet wird. Dazu Vorschläge für die offenen Lanes deiner Mitspieler.
- **Dein Pick:** Einschätzung gegen jeden Gegner.
- **Champion-Details** (öffnen sich als Fenster): Counter, „stark gegen“, Runen, Beschwörerzauber, Items pro Lane, Matchup-Check mit Tipps und situativen Items, Link zu u.gg.
- **Desktop-App:** liest den Champ-Select automatisch aus dem laufenden League-Client (nur lesend) und füllt alles selbst aus.

Champion-, Item-, Runen- und Zauberdaten (inkl. Bilder) kommen **live von Riots offizieller Data Dragon** und werden bei jedem neuen Patch automatisch aktualisiert und lokal gecached (danach auch offline nutzbar).
Die Counter-/Build-Zuordnungen sind kuratierte Erfahrungswerte in `src/data/champions.js` und `src/data/builds.js` – du kannst sie dort jederzeit anpassen.

## Im Browser nutzen (ohne Download)

Die App läuft auch als Webseite – am PC und am Handy. Einmalig aktivieren:

1. Auf GitHub im Repo **Settings → Pages** öffnen.
2. Bei **Source** „Deploy from a branch“ wählen, Branch `claude/lol-counter-guide-desktop-renog5`, Ordner `/ (root)`, **Save**.
3. Nach ca. 1 Minute ist sie erreichbar unter: `https://hoferraffael66-dev.github.io/probe/`

Alles funktioniert im Browser, außer der automatischen Champ-Select-Erkennung (die braucht Zugriff auf den League-Client und geht nur in der Desktop-App).

## Installation (fertige .exe)

1. Auf GitHub im Repo auf **Actions → Windows-Build** gehen, den neuesten Lauf öffnen.
2. Unten unter **Artifacts** `RiftCounter-Windows` herunterladen und entpacken.
3. Entweder `RiftCounter-Portable-*.exe` direkt starten (ohne Installation) oder `Rift Counter Setup *.exe` installieren.

> Windows SmartScreen kann warnen, weil die App nicht signiert ist: „Weitere Informationen“ → „Trotzdem ausführen“.

## Selbst bauen / starten

Voraussetzung: [Node.js](https://nodejs.org) (LTS).

```bash
npm install
npm start        # App starten
npm run dist     # Windows-Installer + portable .exe nach ./dist bauen
```

## Daten anpassen

Jede Zeile in `src/data/champions.js`:

```
ChampionID | Lanes | Archetyp | Wird gecountert von | Countert selbst | Keystone | Kern-Items | Stiefel
```

Archetypen (Item-/Runen-Vorlagen) stehen in `src/data/builds.js`. Item-Namen sind die englischen Riot-Namen; angezeigt werden automatisch die deutschen Namen und Icons.

*Rift Counter ist nicht mit Riot Games verbunden. League of Legends ist eine Marke von Riot Games, Inc.*
