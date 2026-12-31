-- Marketplace: busca ordenada por RELEVÂNCIA (ts_rank), com todos os filtros e paginação numa função.
-- Depende da coluna products.search_tsv (docs/marketplace-search.sql). O dono roda este arquivo no Supabase.
-- O marketplace.html usa esta função quando ela existe; se não existir, cai no caminho atual (ordem alfabética).
--
-- Devolve JSON { total, rows: [...] } já paginado. rows traz só as colunas que a vitrine usa.
-- Ordena por relevância quando p_sort='rel' e há termo de busca; senão respeita 'novo'/'preco'/alfabética.

create or replace function public.marketplace_search(
  p_q            text    default '',
  p_cats         text[]  default null,   -- categorias do catálogo (categoria-mãe/sub); null = sem filtro
  p_cat          text    default null,   -- uma categoria exata
  p_price        boolean default false,  -- só com preço de referência
  p_verified     boolean default false,  -- só fornecedores verificados
  p_forms        text[]  default null,   -- tipos de generic_image (forma, em Medicamentos)
  p_forms_exclude boolean default false, -- true = "Outros" (generic_image FORA de p_forms)
  p_sort         text    default 'rel',  -- 'rel' | 'novo' | 'preco'
  p_limit        int     default 36,
  p_offset       int     default 0
) returns jsonb
language sql
stable
security definer
set search_path = public, extensions
as $$
  with q as (
    select case when coalesce(p_q,'') <> ''
                then websearch_to_tsquery('portuguese', extensions.unaccent(p_q))
           end as ts
  ),
  base as (
    select p.id, p.name, p.name_pt, p.category, p.image_path, p.price_min, p.price_max,
           p.currency, p.price_unit, p.moq, p.variant_count, p.supplier_id, p.reference,
           p.code, p.created_at, p.specs, p.generic_image,
           case when (select ts from q) is not null
                then ts_rank(p.search_tsv, (select ts from q)) else 0 end as _rank
    from public.products p
    where p.published
      and ((select ts from q) is null or p.search_tsv @@ (select ts from q))
      and (p_cat is null or p.category = p_cat)
      and (p_cats is null or p.category = any(p_cats))
      and (not p_price or p.price_min is not null)
      and (not p_verified or exists (
            select 1 from public.marketplace_suppliers ms
            where ms.id = p.supplier_id and ms.verified))
      and (p_forms is null or (
            case when p_forms_exclude
                 then not (p.generic_image = any(p_forms))
                 else (p.generic_image = any(p_forms)) end))
  ),
  page as (
    select b.*, row_number() over (
      order by
        case when p_sort='rel' and (select ts from q) is not null then b._rank end desc,
        case when p_sort='novo' then b.created_at end desc,
        case when p_sort='preco' then b.price_min end asc nulls last,
        case when (p_sort not in ('novo','preco')) or (select ts from q) is null then lower(b.name) end asc,
        b.id
    ) as _rn
    from base b
    order by _rn
    offset greatest(p_offset,0) limit least(greatest(p_limit,1),100)
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'rows',  coalesce((select jsonb_agg((to_jsonb(page) - '_rank') - '_rn' order by _rn) from page), '[]'::jsonb)
  );
$$;

grant execute on function public.marketplace_search(text,text[],text,boolean,boolean,text[],boolean,text,int,int)
  to anon, authenticated;
