-- Schrottplatz – Materialbilanz: Datenbank einrichten
-- In Supabase: SQL Editor → New query → alles einfügen → Run

create table if not exists public.buchungen (
  id      bigint generated always as identity primary key,
  ts      timestamptz not null default now(),
  nr      text        not null,
  typ     text        not null check (typ in ('+', '-', 'inv')),
  kg      integer     not null check (kg >= 0),
  user_id uuid        not null default auth.uid() references auth.users(id),
  geraet  text
);

-- Nur angemeldete Benutzer dürfen lesen, buchen und löschen (Rückgängig)
alter table public.buchungen enable row level security;

drop policy if exists "lesen"    on public.buchungen;
drop policy if exists "buchen"   on public.buchungen;
drop policy if exists "loeschen" on public.buchungen;

create policy "lesen"    on public.buchungen for select to authenticated using (true);
create policy "buchen"   on public.buchungen for insert to authenticated with check (user_id = auth.uid());
create policy "loeschen" on public.buchungen for delete to authenticated using (true);

-- Rechte für angemeldete Benutzer (bei neuen Projekten nicht automatisch gesetzt)
grant select, insert, delete on public.buchungen to authenticated;

-- Live-Abgleich zwischen Handy und Monitor
alter publication supabase_realtime add table public.buchungen;
