-- Rastreamento completo do site (rodar DEPOIS de docs/site-visits.sql)
-- Supabase → SQL Editor → colar tudo → Run. Pode rodar de novo sem problema.
--
-- O que muda em site_visits:
--  • cada linha passa a ser um "evento": view (abriu a página), click (botão importante),
--    register_step (chegou numa etapa do cadastro), lead, signup (cadastro concluído), engaged (tempo e rolagem ao sair)
--  • visitor: identificador do aparelho (fica no navegador), para reconhecer quem volta e ligar as visitas ao cadastro
--  • ip, country, region, city: preenchidos pela função da Vercel (/api/v), não pelo navegador
--  • o IP é apagado depois de 90 dias (o resto fica), como diz a política de privacidade (/privacy)

alter table public.site_visits add column if not exists event      text not null default 'view';
alter table public.site_visits add column if not exists label      text;
alter table public.site_visits add column if not exists value      integer;
alter table public.site_visits add column if not exists visitor    text;
alter table public.site_visits add column if not exists ip         text;
alter table public.site_visits add column if not exists country    text;
alter table public.site_visits add column if not exists region     text;
alter table public.site_visits add column if not exists city       text;
alter table public.site_visits add column if not exists user_agent text;
alter table public.site_visits add column if not exists screen     text;

alter table public.site_visits drop constraint if exists site_visits_event_check;
alter table public.site_visits add constraint site_visits_event_check
  check (event in ('view','click','register_step','lead','signup','engaged'));
alter table public.site_visits drop constraint if exists site_visits_sizes_check;
alter table public.site_visits add constraint site_visits_sizes_check check (
  coalesce(length(label),0) <= 120 and coalesce(length(visitor),0) <= 64 and coalesce(length(ip),0) <= 64
  and coalesce(length(country),0) <= 8 and coalesce(length(region),0) <= 80 and coalesce(length(city),0) <= 120
  and coalesce(length(user_agent),0) <= 400 and coalesce(length(screen),0) <= 20
  and (value is null or value between 0 and 86400));

create index if not exists site_visits_visitor_idx on public.site_visits (visitor, created_at desc);
create index if not exists site_visits_signup_idx on public.site_visits (label) where event = 'signup';

-- Apaga o IP das linhas com mais de 90 dias
create or replace function public.purge_old_visit_ips() returns integer
language sql security definer set search_path = public as $$
  with u as (update public.site_visits set ip = null
             where ip is not null and created_at < now() - interval '90 days' returning 1)
  select count(*)::int from u;
$$;
revoke all on function public.purge_old_visit_ips() from public, anon, authenticated;

-- Roda todo dia às 03:00 (UTC) se o pg_cron estiver disponível no projeto
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'purge-visit-ips';
  perform cron.schedule('purge-visit-ips', '0 3 * * *', 'select public.purge_old_visit_ips()');
exception when others then
  raise notice 'pg_cron indisponível (%). Ative em Database → Extensions → pg_cron e rode este arquivo de novo.', sqlerrm;
end $$;
