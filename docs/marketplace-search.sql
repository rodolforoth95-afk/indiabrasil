-- Performance do marketplace (Fase 3): busca por palavra com índice (full-text) em vez de ILIKE.
-- O dono roda este arquivo no Supabase (SQL Editor). O marketplace.html funciona ANTES de rodar
-- (cai no ILIKE antigo automaticamente) e passa a usar o full-text assim que a coluna existir.
--
-- Hoje a busca faz ILIKE *palavra* em 6 campos — curinga no início NÃO usa índice, então varre as
-- ~14 mil linhas a cada busca (~0,5–2 s). Aqui criamos uma coluna tsvector (com os campos já sem
-- acento e normalizados em português) e um índice GIN. A busca passa a ser por índice (~100 ms),
-- ignora acento ("cha" acha "chá") e dá para ordenar por relevância no futuro.

-- unaccent: remove acentos (fica no schema extensions no Supabase)
create extension if not exists unaccent with schema extensions;

-- Coluna do índice de busca
alter table public.products add column if not exists search_tsv tsvector;

-- Recalcula o tsvector da linha. Trigger (não coluna gerada) porque unaccent não é "immutable".
-- Pesos: nome/nome_pt = A (mais forte), termos de busca/categoria/código = B, descrição = C.
create or replace function public.products_search_tsv()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  new.search_tsv :=
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.name_pt,''))),      'A') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.name,''))),         'A') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.search_terms,''))), 'B') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.category,''))),     'B') ||
    setweight(to_tsvector('simple',     extensions.unaccent(coalesce(new.code,''))),         'B') ||
    setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(new.description,''))),  'C');
  return new;
end;
$$;

drop trigger if exists products_search_tsv_trg on public.products;
create trigger products_search_tsv_trg
  before insert or update of name, name_pt, search_terms, category, code, description
  on public.products
  for each row execute function public.products_search_tsv();

-- Preenche as linhas que já existem. Calcula direto (NÃO via trigger: a trigger só dispara quando
-- se altera name/name_pt/search_terms/category/code/description, não a própria search_tsv).
update public.products set search_tsv =
  setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(name_pt,''))),      'A') ||
  setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(name,''))),         'A') ||
  setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(search_terms,''))), 'B') ||
  setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(category,''))),     'B') ||
  setweight(to_tsvector('simple',     extensions.unaccent(coalesce(code,''))),         'B') ||
  setweight(to_tsvector('portuguese', extensions.unaccent(coalesce(description,''))),  'C');

-- Índice GIN: é ele que torna a busca por palavra rápida.
create index if not exists products_search_tsv_idx on public.products using gin (search_tsv);

-- Nota: o front-end manda a consulta JÁ sem acento e com config 'portuguese' (textSearch websearch),
-- batendo com a coluna acima. Se esta migração não tiver rodado, o site usa o ILIKE antigo (fallback).
