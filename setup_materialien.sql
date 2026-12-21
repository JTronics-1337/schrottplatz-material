-- Schrottplatz – Materialbilanz: Tabelle für die Schrottnummern
-- In Supabase: SQL Editor → neue Query → alles einfügen → Run
-- Ändert die Buchungen NICHT.

create table if not exists public.materialien (
  nr       text        primary key,
  name     text        not null default '',
  aktiv    boolean     not null default true,
  erstellt timestamptz not null default now()
);

alter table public.materialien enable row level security;

drop policy if exists "lesen"   on public.materialien;
drop policy if exists "anlegen" on public.materialien;
drop policy if exists "aendern" on public.materialien;

create policy "lesen"   on public.materialien for select to authenticated using (true);
create policy "anlegen" on public.materialien for insert to authenticated with check (true);
create policy "aendern" on public.materialien for update to authenticated using (true) with check (true);

grant select, insert, update on public.materialien to authenticated;

-- bisherige 40 Nummern übernehmen
insert into public.materialien (nr) values
('3110'), ('3117'), ('3118'), ('3602'), ('3603'), ('3604'), ('3640'), ('3721'), ('3751'), ('3792'), ('3610'), ('3967'), ('3968'), ('3969'), ('3970'), ('396C'), ('3974'), ('7010'), ('7032'), ('7037'), ('2065'), ('3213'), ('3913'), ('3914'), ('5001'), ('5002'), ('5003'), ('5004'), ('5005'), ('5006'), ('5007'), ('5008'), ('5009'), ('5010'), ('5011'), ('5012'), ('5013'), ('5014'), ('5015'), ('7195')
on conflict (nr) do nothing;

-- Live-Abgleich
alter publication supabase_realtime add table public.materialien;
