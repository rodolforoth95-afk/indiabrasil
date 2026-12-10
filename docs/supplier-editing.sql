-- Autoatendimento do fornecedor no /portal com aprovação da equipe.
--
-- Fornecedor PROPÕE mudanças no produto (foto, preço, infos) -> product_edits (pending)
--   -> a equipe aprova (apply) ou recusa (reject) no /admin. Só então a vitrine muda.
-- Dados da EMPRESA e UPLOAD de catálogo: direto (sem aprovação).
-- EXCLUIR produto: direto (sem aprovação).
--
-- Reaproveita public.my_supplier_ids() (portal-setup.sql), public.is_admin() e public.has_2fa().
-- Rodar no SQL Editor do Supabase.

-- ───────────────────────── 1) Pedidos de alteração de produto ─────────────────────────
create table if not exists public.product_edits (
  id           uuid primary key default gen_random_uuid(),
  product_id   uuid not null references public.products (id)  on delete cascade,
  supplier_id  uuid not null references public.suppliers (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending','approved','rejected')),
  changes      jsonb not null default '{}',   -- {price_min,price_max,currency,price_unit,moq,description,specs}
  image_path   text,                          -- foto nova proposta (bucket product-images); null = sem troca
  created_at   timestamptz not null default now(),
  reviewed_at  timestamptz,
  reviewed_by  text,                          -- e-mail do admin que revisou
  review_note  text                           -- motivo, quando recusado
);
create index if not exists product_edits_pending_idx on public.product_edits (status, created_at);
create index if not exists product_edits_product_idx on public.product_edits (product_id);

alter table public.product_edits enable row level security;

-- Fornecedor vê as suas; admin vê e gerencia todas (inserção do fornecedor é via função abaixo)
drop policy if exists "supplier reads own edits" on public.product_edits;
create policy "supplier reads own edits"
  on public.product_edits for select to authenticated
  using (public.has_2fa() and supplier_id in (select public.my_supplier_ids()));

drop policy if exists "admins manage edits" on public.product_edits;
create policy "admins manage edits"
  on public.product_edits for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ───────────────────────── 2) Fornecedor propõe uma alteração ─────────────────────────
-- Vai para a fila de aprovação. Substitui a pendente anterior (uma pendente por produto).
create or replace function public.request_product_edit(p_product uuid, p_changes jsonb, p_image text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_sup uuid; v_id uuid;
begin
  select supplier_id into v_sup from public.products where id = p_product;
  if v_sup is null or v_sup not in (select public.my_supplier_ids()) then
    raise exception 'not allowed';
  end if;
  delete from public.product_edits where product_id = p_product and status = 'pending';
  insert into public.product_edits (product_id, supplier_id, changes, image_path)
    values (p_product, v_sup, coalesce(p_changes, '{}'::jsonb), nullif(p_image, ''))
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.request_product_edit(uuid, jsonb, text) from public, anon;
grant execute on function public.request_product_edit(uuid, jsonb, text) to authenticated;

-- ───────────────────────── 3) Fornecedor exclui o próprio produto (direto) ─────────────────────────
create or replace function public.delete_my_product(p_product uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if (select supplier_id from public.products where id = p_product) not in (select public.my_supplier_ids()) then
    raise exception 'not allowed';
  end if;
  delete from public.products where id = p_product;
end $$;
revoke all on function public.delete_my_product(uuid) from public, anon;
grant execute on function public.delete_my_product(uuid) to authenticated;

-- ───────────────────────── 4) Fornecedor edita os dados da empresa (direto) ─────────────────────────
-- Só colunas permitidas; nunca status/reference/email.
create or replace function public.update_my_company(p jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  select id into v_id from public.suppliers where id in (select public.my_supplier_ids()) limit 1;
  if v_id is null then raise exception 'not allowed'; end if;
  update public.suppliers set
    company_name     = coalesce(p->>'company_name', company_name),
    business_type    = coalesce(p->>'business_type', business_type),
    website          = coalesce(p->>'website', website),
    city             = coalesce(p->>'city', city),
    state            = coalesce(p->>'state', state),
    iec              = coalesce(p->>'iec', iec),
    gstin            = coalesce(p->>'gstin', gstin),
    year_established = coalesce(nullif(p->>'year_established','')::int, year_established),
    export_turnover  = coalesce(p->>'export_turnover', export_turnover),
    latam_experience = coalesce(p->>'latam_experience', latam_experience),
    contact_name     = coalesce(p->>'contact_name', contact_name),
    designation      = coalesce(p->>'designation', designation),
    mobile           = coalesce(p->>'mobile', mobile),
    main_products    = coalesce(p->>'main_products', main_products),
    categories       = case when p ? 'categories'     then (select array(select jsonb_array_elements_text(p->'categories')))     else categories end,
    certifications   = case when p ? 'certifications' then (select array(select jsonb_array_elements_text(p->'certifications'))) else certifications end
  where id = v_id;
end $$;
revoke all on function public.update_my_company(jsonb) from public, anon;
grant execute on function public.update_my_company(jsonb) to authenticated;

-- ───────────────────────── 5) Fornecedor anexa um catálogo que acabou de subir ─────────────────────────
create or replace function public.add_my_catalogue_file(p_path text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_ref text;
begin
  select id, reference into v_id, v_ref from public.suppliers where id in (select public.my_supplier_ids()) limit 1;
  if v_id is null then raise exception 'not allowed'; end if;
  if split_part(p_path, '/', 1) <> v_ref then raise exception 'invalid path'; end if;  -- só a própria pasta
  update public.suppliers
    set catalogue_files = array_append(coalesce(catalogue_files, '{}'), p_path)
  where id = v_id;
end $$;
revoke all on function public.add_my_catalogue_file(text) from public, anon;
grant execute on function public.add_my_catalogue_file(text) to authenticated;

-- ───────────────────────── 6) Equipe aprova a alteração (aplica na vitrine) ─────────────────────────
create or replace function public.apply_product_edit(p_edit uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare e public.product_edits; c jsonb;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  select * into e from public.product_edits where id = p_edit;
  if e.id is null then raise exception 'not found'; end if;
  c := coalesce(e.changes, '{}'::jsonb);
  update public.products set
    price_min   = case when c ? 'price_min'   then nullif(c->>'price_min','')::numeric else price_min end,
    price_max   = case when c ? 'price_max'   then nullif(c->>'price_max','')::numeric else price_max end,
    currency    = case when c ? 'currency'    then nullif(c->>'currency','')           else currency end,
    price_unit  = case when c ? 'price_unit'  then nullif(c->>'price_unit','')          else price_unit end,
    moq         = case when c ? 'moq'         then nullif(c->>'moq','')                 else moq end,
    description = case when c ? 'description'  then nullif(c->>'description','')         else description end,
    specs       = case when c ? 'specs'       then coalesce(c->'specs','{}'::jsonb)     else specs end,
    image_path  = coalesce(e.image_path, image_path)
  where id = e.product_id;
  update public.product_edits
    set status = 'approved', reviewed_at = now(),
        reviewed_by = (select email from auth.users where id = auth.uid()), review_note = null
  where id = p_edit;
end $$;
revoke all on function public.apply_product_edit(uuid) from public, anon;
grant execute on function public.apply_product_edit(uuid) to authenticated;

-- ───────────────────────── 7) Equipe recusa a alteração ─────────────────────────
create or replace function public.reject_product_edit(p_edit uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  update public.product_edits
    set status = 'rejected', reviewed_at = now(),
        reviewed_by = (select email from auth.users where id = auth.uid()), review_note = p_note
  where id = p_edit;
end $$;
revoke all on function public.reject_product_edit(uuid, text) from public, anon;
grant execute on function public.reject_product_edit(uuid, text) to authenticated;

-- ───────────────────────── 8) Storage: uploads do fornecedor ─────────────────────────
-- Foto proposta: product-images/pending/<reference>/arquivo
drop policy if exists "supplier uploads pending image" on storage.objects;
create policy "supplier uploads pending image"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'product-images' and public.has_2fa()
    and (storage.foldername(name))[1] = 'pending'
    and (storage.foldername(name))[2] in (
      select reference from public.suppliers where id in (select public.my_supplier_ids())
    )
  );

-- Catálogo: catalogues/<reference>/arquivo (leitura já existe em portal-setup.sql)
drop policy if exists "supplier uploads own catalogues" on storage.objects;
create policy "supplier uploads own catalogues"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'catalogues' and public.has_2fa()
    and (storage.foldername(name))[1] in (
      select reference from public.suppliers where id in (select public.my_supplier_ids())
    )
  );
