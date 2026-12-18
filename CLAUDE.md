# Schrottplatz – Materialbilanz

Statische Web-App (GitHub Pages) für den Kranfahrer am Schrottplatz: Materialnummer antippen, kg von der Kranwaage eintippen, „+ Zubuchen“ oder „− Abbuchen“. Bestand je Materialnummer = Startgewicht + Buchungen.

- `index.html` – komplette App (HTML/CSS/JS in einer Datei), bedienbar am Handy und am Monitor in der Krankabine (ab 900 px Breite Tastatur rechts daneben).
- `materialien.js` – Materialliste (`nr`, `name`, `start` in kg). Nur diese Datei ändern, um Materialien zu pflegen.
- Buchungen liegen nur im Browser des Geräts (localStorage, Schlüssel `schrottplatz-material-v1`). Export als CSV (Semikolon, UTF-8 mit BOM) für Excel.
- Inventur setzt den Bestand einer Nummer neu (Buchungstyp `inv`).
- Repo ist öffentlich: keine vertraulichen Daten hineinschreiben.
- Vor Änderungen am Repo dem Nutzer sagen, was geändert wird.
