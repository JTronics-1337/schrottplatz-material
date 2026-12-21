# Schrottplatz – Materialbilanz

Statische Web-App (GitHub Pages) für den Kranfahrer am Schrottplatz: Materialnummer antippen, kg von der Kranwaage eintippen, „+ Zubuchen“ oder „− Abbuchen“. Bestand je Materialnummer = Startgewicht + Buchungen.

- `index.html` – Oberfläche (HTML/CSS), Logik in `app.js`; bedienbar am Handy und am Monitor in der Krankabine (ab 900 px Breite Tastatur rechts daneben).
- Schrottnummern liegen in der Supabase-Tabelle `materialien` (nr, name, aktiv); Einrichtung `setup_materialien.sql`. Pflege direkt in der App unter „Mehr → Nummern verwalten“ (hinzufügen, aus-/einblenden – nie löschen, damit Buchungen erhalten bleiben). `materialien.js` ist nur noch Ersatzliste, falls die Tabelle nicht erreichbar ist.
- Kacheln sortiert: Nummer links mit Nullen aufgefüllt, dann Zeichenvergleich (3969 < 396C < 3970).
- Buchungen liegen zentral in Supabase (Server Frankfurt), Tabelle `buchungen` (id, ts, nr, typ, kg, user_id, geraet); Einrichtung in `setup.sql` (RLS: nur angemeldete Benutzer). Live-Abgleich über Supabase Realtime. Ohne Netz landen Buchungen in einer lokalen Warteschlange und werden automatisch nachgesendet. Export als CSV (Semikolon, UTF-8 mit BOM) für Excel.
- `config.js` – Supabase Project URL + anon/publishable Key (öffentlich ok). Niemals service_role/secret Key ins Repo.
- `supabase.js` – supabase-js 2.120.1 (UMD) lokal mitgeliefert, damit kein CDN nötig ist (Firmennetz).
- Inventur setzt den Bestand einer Nummer neu (Buchungstyp `inv`).
- Repo ist öffentlich: keine vertraulichen Daten hineinschreiben.
- Vor Änderungen am Repo dem Nutzer sagen, was geändert wird.
- Login über Supabase Auth: Benutzername wird zu `<name>@schrottplatz.local`; Benutzer werden in Supabase von Hand angelegt (Registrierung abgeschaltet). Sitzung bleibt bis „Abmelden“.
- Startgewichte sind 0 und werden in der App über „Startgewicht / Inventur“ gesetzt.
