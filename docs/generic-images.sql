-- Imagem genérica por tipo de produto (produtos sem foto própria)
-- Rodar UMA vez no Supabase (SQL Editor). Depois, em cada fornecedor já publicado, clicar em
-- "Atualizar vitrine" no /admin para os produtos receberem o nome em português e o tipo de imagem.
-- 1) coluna com o tipo escolhido pela IA (ou trocado no /admin); a lista de tipos está em assets/js/generic-images.js
alter table public.products add column if not exists generic_image text;

-- 2) "Publicar no marketplace" passa a copiar generic_image (e garante a cópia de name_pt,
--    que a versão antiga da função no banco não copiava)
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
  insert into public.products (supplier_id, reference, code, name, name_pt, category, description, search_terms, image_path, generic_image,
    price_min, price_max, currency, price_unit, moq, specs, variants, variant_count, certifications, source)
  select p_supplier, v_ref,
    coalesce(p->'specs'->>'Código', p->>'code'),
    p->>'name', p->>'name_pt', p->>'category', p->>'description', p->>'search_terms', p->>'image', p->>'generic_image',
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

-- 3) Trocar o tipo de imagem de um produto pelo /admin (resumo do catálogo). p_index = posição do produto
--    em summary.products (começa em 0); p_type vazio = volta para o automático. Se o fornecedor já estiver
--    publicado, troca também na vitrine.
create or replace function public.set_generic_image(p_supplier uuid, p_index integer, p_type text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_name text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.catalogue_summaries
     set summary = jsonb_set(summary, array['products', p_index::text, 'generic_image'],
                             coalesce(to_jsonb(nullif(p_type, '')), 'null'::jsonb), true),
         updated_at = now()
   where supplier_id = p_supplier
  returning summary->'products'->p_index->>'name' into v_name;
  if v_name is null then raise exception 'Produto não encontrado no resumo'; end if;
  update public.products set generic_image = nullif(p_type, '')
   where supplier_id = p_supplier and name = v_name;
end $$;
grant execute on function public.set_generic_image(uuid, integer, text) to authenticated;
