-- Tradução dos produtos para o comprador brasileiro (name_pt + search_terms).
-- Rode isto UMA VEZ no Supabase (SQL Editor) ANTES de publicar o novo marketplace.
-- É seguro rodar de novo (idempotente).

-- 1) Colunas novas na tabela de produtos
alter table public.products add column if not exists name_pt text;
alter table public.products add column if not exists search_terms text;

-- 2) O botão "Publicar no marketplace" do /admin passa a copiar name_pt e search_terms
create or replace function public.publish_catalogue(p_supplier uuid)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sum jsonb; v_ref text; v_n integer;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select c.summary, s.reference into v_sum, v_ref
  from public.catalogue_summaries c join public.suppliers s on s.id = c.supplier_id
  where c.supplier_id = p_supplier;
  if v_sum is null then raise exception 'Este fornecedor ainda não tem resumo do catálogo'; end if;

  delete from public.products where supplier_id = p_supplier;
  insert into public.products (supplier_id, reference, code, name, name_pt, category, description, search_terms, image_path,
    price_min, price_max, currency, price_unit, moq, specs, variants, variant_count, certifications, source)
  select p_supplier, v_ref,
    coalesce(p->'specs'->>'Código', p->>'code'),
    p->>'name', p->>'name_pt', p->>'category', p->>'description', p->>'search_terms', p->>'image',
    nullif(p->>'price_min','')::numeric, nullif(p->>'price_max','')::numeric,
    v_sum->>'currency', p->>'price_unit', p->>'moq',
    coalesce(p->'specs','{}'::jsonb), coalesce(p->'variants','[]'::jsonb),
    jsonb_array_length(coalesce(p->'variants','[]'::jsonb)),
    coalesce(array(select jsonb_array_elements_text(coalesce(p->'certifications','[]'::jsonb))), '{}'),
    p->>'source'
  from jsonb_array_elements(coalesce(v_sum->'products','[]'::jsonb)) p
  where coalesce(p->>'name','') <> '';
  get diagnostics v_n = row_count;

  update public.suppliers set status = 'published' where id = p_supplier;
  return v_n;
end $$;
