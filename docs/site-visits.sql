-- Visitas do site (landing indiabrazil.com.br e cadastro /register)
-- Rodar uma vez no Supabase: SQL Editor → colar tudo → Run.
-- Anônimo: nada de nome, e-mail ou IP. Só página, de onde veio, aparelho e fuso horário (dá a ideia do país).
-- O site (chave pública) só consegue INSERIR; só administradores leem (aparece em /admin → Visitas).

create table if not exists public.site_visits (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  session      text check (length(session) <= 64),
  page         text not null check (length(page) <= 120),
  host         text check (length(host) <= 80),
  source       text check (source is null or source in ('direct','search','social','referral','campaign')),
  referrer     text check (length(referrer) <= 200),
  utm_source   text check (length(utm_source) <= 100),
  utm_campaign text check (length(utm_campaign) <= 100),
  device       text check (device is null or device in ('mobile','desktop')),
  tz           text check (length(tz) <= 60),
  lang         text check (length(lang) <= 20)
);
create index if not exists site_visits_created_idx on public.site_visits (created_at desc);
alter table public.site_visits enable row level security;

drop policy if exists "anyone logs a visit" on public.site_visits;
create policy "anyone logs a visit"
  on public.site_visits for insert to anon, authenticated with check (true);

drop policy if exists "admins read visits" on public.site_visits;
create policy "admins read visits"
  on public.site_visits for select to authenticated using (public.is_admin());

grant insert on public.site_visits to anon, authenticated;
grant select on public.site_visits to authenticated;
