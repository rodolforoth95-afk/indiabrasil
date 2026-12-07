-- =====================================================================
-- India Brasil – IP, país, estado e cidade nos eventos do marketplace
-- Rode DEPOIS de marketplace-setup.sql e supplier-analytics.sql.
-- Supabase → SQL Editor → cole tudo → Run. Pode rodar de novo sem problema.
--
-- Antes, os eventos do marketplace iam direto do navegador (sem IP/país).
-- Agora passam pela função da Vercel (/api/m), que acrescenta IP, país,
-- estado e cidade pelos cabeçalhos da requisição (o navegador nunca escolhe).
-- O IP é apagado depois de 90 dias, como a política de privacidade (/privacy).
-- =====================================================================

alter table public.marketplace_events add column if not exists ip      text check (ip is null or length(ip) <= 64);
alter table public.marketplace_events add column if not exists country text check (country is null or length(country) <= 8);
alter table public.marketplace_events add column if not exists region  text check (region is null or length(region) <= 80);
alter table public.marketplace_events add column if not exists city    text check (city is null or length(city) <= 120);

-- Apaga o IP dos eventos com mais de 90 dias (o resto fica)
create or replace function public.purge_old_marketplace_ips() returns integer
language sql security definer set search_path = public as $$
  with u as (update public.marketplace_events set ip = null
             where ip is not null and created_at < now() - interval '90 days' returning 1)
  select count(*)::int from u;
$$;
revoke all on function public.purge_old_marketplace_ips() from public, anon, authenticated;

-- Roda todo dia às 03:15 (UTC) se o pg_cron estiver disponível no projeto
do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'purge-mkt-ips';
  perform cron.schedule('purge-mkt-ips', '15 3 * * *', 'select public.purge_old_marketplace_ips()');
exception when others then
  raise notice 'pg_cron indisponível (%). Ative em Database → Extensions → pg_cron e rode este arquivo de novo.', sqlerrm;
end $$;
