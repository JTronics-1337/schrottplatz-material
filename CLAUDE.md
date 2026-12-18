# Schrottplatz – Materialbilanz

Statische Web-App (GitHub Pages) für den Kranfahrer am Schrottplatz: Materialnummer antippen, kg von der Kranwaage eintippen, „+ Zubuchen“ oder „− Abbuchen“. Bestand je Materialnummer = Startgewicht + Buchungen.

- `index.html` – komplette App (HTML/CSS/JS in einer Datei), bedienbar am Handy und am Monitor in der Krankabine (ab 900 px Breite Tastatur rechts daneben).
- `materialien.js` – Materialliste (`nr`, `name`, `start` in kg). Nur diese Datei ändern, um Materialien zu pflegen.
- Buchungen liegen nur im Browser des Geräts (localStorage, Schlüssel `schrottplatz-material-v1`). Export als CSV (Semikolon, UTF-8 mit BOM) für Excel.
- Inventur setzt den Bestand einer Nummer neu (Buchungstyp `inv`).
- Repo ist öffentlich: keine vertraulichen Daten hineinschreiben.
- Vor Änderungen am Repo dem Nutzer sagen, was geändert wird.
- Login-Seite: einfacher Zugangsschutz im Browser (SHA-256 von `benutzer:passwort` in `LOGIN_HASH`), bleibt am Gerät angemeldet bis „Abmelden“ unter „Mehr“. Kein echter Schutz, da öffentliches Repo – nur gegen zufällige Aufrufe.
- Startgewichte stehen in `materialien.js` auf 0 und werden in der App über „Startgewicht / Inventur“ gesetzt.
