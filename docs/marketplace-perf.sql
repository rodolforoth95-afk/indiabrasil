-- Performance do marketplace (Fase 1): tirar do cliente a varredura do catálogo inteiro.
-- O dono roda este arquivo no Supabase (SQL Editor) ANTES do deploy do marketplace.html novo.
--
-- Hoje o marketplace.html, para montar a barra/contagem de categorias, baixava TODOS os produtos
-- publicados (~14 mil linhas, ~14 requisições). Estas funções devolvem só o resumo agregado, numa
-- chamada só de poucos KB. São SECURITY DEFINER mas filtram published = true, então só expõem o que
-- já é público na vitrine.

-- 1) Contagem por (categoria, forma) + uma imagem de capa. O cliente agrega em categorias-mãe e
--    subcategorias (inclusive as FORMAS de Medicamentos, que dependem de generic_image).
create or replace function public.marketplace_categories()
returns table(category text, generic_image text, n bigint, img text)
language sql
stable
security definer
set search_path = public
as $$
  select
    category,
    generic_image,
    count(*)::bigint as n,
    (array_remove(array_agg(image_path order by id), null))[1] as img
  from public.products
  where published and category is not null
  group by category, generic_image;
$$;

grant execute on function public.marketplace_categories() to anon, authenticated;

-- 2) Números da home numa chamada só (substitui baixar todos os fornecedores + 2 counts separados).
create or replace function public.marketplace_stats()
returns table(products bigint, suppliers bigint, verified bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    (select count(*) from public.products where published),
    (select count(*) from public.marketplace_suppliers),
    (select count(*) from public.marketplace_suppliers where verified);
$$;

grant execute on function public.marketplace_stats() to anon, authenticated;

-- Índice que ajuda a ordenação/paginação da busca (a lista usa published + order by).
-- Opcional, mas recomendado com dezenas de milhares de produtos.
create index if not exists products_published_created_idx
  on public.products (published, created_at desc)
  where published;

create index if not exists products_published_category_idx
  on public.products (published, category)
  where published;
