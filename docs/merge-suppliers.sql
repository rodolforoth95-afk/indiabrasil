-- =====================================================================
-- India Brazil – um fornecedor por empresa (junta cadastros repetidos pelo IEC)
-- Rode DEPOIS de email-suppliers.sql, generic-images.sql e supplier-analytics.sql,
-- e ANTES do deploy do site (o /admin e as APIs passam a ler as colunas novas).
-- Supabase > SQL Editor > New query > cole tudo > Run. Pode rodar de novo sem problema.
--
-- Rodar este arquivo NÃO junta nenhum cadastro existente. Ele só prepara:
--  • Cadastro novo com o MESMO IEC e o MESMO e-mail de um já verificado: entra no mais
--    antigo (mesmo IB-XXXX), só preenche campos vazios e acrescenta os catálogos.
--  • Mesmo IEC com e-mail DIFERENTE: cria separado, como hoje, e o /admin avisa. O IEC não é
--    secreto (sai impresso em catálogos), então quem confirma a junção é a equipe.
--  • Função merge_suppliers(), usada pelo botão "Juntar" do /admin. O repetido não é
--    apagado: fica arquivado, apontando para o cadastro que ficou (merged_into).
-- =====================================================================

-- 1) Colunas novas ---------------------------------------------------------------
alter table public.suppliers add column if not exists merged_into    uuid references public.suppliers (id);
alter table public.suppliers add column if not exists merged_at      timestamptz;
alter table public.suppliers add column if not exists resubmitted_at timestamptz;  -- último recadastro (o /admin avisa que há catálogo novo)
create index if not exists suppliers_merged_into_idx on public.suppliers (merged_into) where merged_into is not null;

-- Histórico das junções: guarda como cada lado estava, para conferir ou desfazer à mão
create table if not exists public.supplier_merges (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  merged_by  uuid default auth.uid(),
  keep_id    uuid not null references public.suppliers (id) on delete cascade,
  dup_id     uuid not null references public.suppliers (id) on delete cascade,
  before     jsonb not null,
  result     jsonb not null
);
alter table public.supplier_merges enable row level security;
revoke all on public.supplier_merges from anon, authenticated;
grant select on public.supplier_merges to authenticated;
drop policy if exists "admins read merges" on public.supplier_merges;
create policy "admins read merges" on public.supplier_merges for select to authenticated using (public.is_admin());

-- Cadastro arquivado não volta ao ar por engano
create or replace function public.supplier_merged_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.merged_into is not null and new.status is distinct from 'rejected' then
    raise exception 'Este cadastro foi juntado a outro. Use o cadastro principal.';
  end if;
  return new;
end $$;
drop trigger if exists supplier_merged_guard on public.suppliers;
create trigger supplier_merged_guard before update on public.suppliers
  for each row execute function public.supplier_merged_guard();

-- 2) Portal: quem entrou com o e-mail de um cadastro juntado acessa o principal ---
create or replace function public.my_supplier_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct coalesce(s.merged_into, s.id)
  from public.suppliers s
  join auth.users u on u.id = auth.uid()
  where u.email_confirmed_at is not null
    and lower(s.email) = lower(u.email)
$$;
revoke all on function public.my_supplier_ids() from public, anon;
grant execute on function public.my_supplier_ids() to authenticated;

-- 3) Juntar dois cadastros (só administradores) -----------------------------------
-- p_keep = o que fica; p_dup = o repetido. p_add = posições (a partir de 0) dos produtos do
-- resumo do repetido que entram no principal; NULL = todos os que não têm o mesmo nome.
create or replace function public.merge_suppliers(p_keep uuid, p_dup uuid, p_add integer[] default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  k public.suppliers%rowtype;
  d public.suppliers%rowtype;
  ks jsonb; ds jsonb; v_add jsonb; v_names text[]; v_all jsonb;
  v_before jsonb; v_result jsonb;
  v_rfqs uuid[]; v_quotes uuid[]; v_prods jsonb;
  v_live integer := 0; n_add integer := 0; n_rfqs integer := 0;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_keep is null or p_dup is null or p_keep = p_dup then raise exception 'Escolha dois cadastros diferentes'; end if;

  perform 1 from public.suppliers where id in (p_keep, p_dup) order by id for update;
  select * into k from public.suppliers where id = p_keep;
  if not found then raise exception 'Cadastro principal não encontrado'; end if;
  select * into d from public.suppliers where id = p_dup;
  if not found then raise exception 'Cadastro repetido não encontrado'; end if;
  if k.merged_into is not null or d.merged_into is not null then raise exception 'Um dos cadastros já foi juntado a outro'; end if;
  if exists (select 1 from public.catalogue_jobs where supplier_id in (p_keep, p_dup) and status = 'processing') then
    raise exception 'A IA está processando um destes catálogos. Espere terminar e tente de novo';
  end if;

  select summary into ks from public.catalogue_summaries where supplier_id = p_keep;
  select summary into ds from public.catalogue_summaries where supplier_id = p_dup;
  select coalesce(array_agg(id), '{}') into v_rfqs   from public.rfqs       where supplier_id = p_dup;
  select coalesce(array_agg(id), '{}') into v_quotes from public.rfq_quotes where supplier_id = p_dup;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'published', published)), '[]') into v_prods
    from public.products where supplier_id = p_dup;
  v_before := jsonb_build_object('keep', to_jsonb(k), 'dup', to_jsonb(d), 'keep_summary', ks,
                                 'rfqs', to_jsonb(v_rfqs), 'quotes', to_jsonb(v_quotes), 'products', v_prods);

  -- a) Produtos do resumo do repetido que entram
  select coalesce(jsonb_agg(p order by i), '[]'), coalesce(array_agg(p->>'name'), '{}'), count(*)
    into v_add, v_names, n_add
  from (select e.p, (e.o - 1)::int as i
        from jsonb_array_elements(coalesce(ds->'products', '[]')) with ordinality e(p, o)) x
  where case when p_add is not null then x.i = any (p_add)
        else not exists (select 1 from jsonb_array_elements(coalesce(ks->'products', '[]')) q
                         where regexp_replace(lower(q->>'name'), '[^[:alnum:]]', '', 'g')
                             = regexp_replace(lower(x.p->>'name'), '[^[:alnum:]]', '', 'g')) end;

  -- b) Resumo: o repetido continua com o dele guardado; o principal ganha os produtos escolhidos
  if ds is not null and (n_add > 0 or ks is null) then
    if ks is not null and nullif(ks->>'currency', '') is not null and nullif(ds->>'currency', '') is not null
       and ks->>'currency' <> ds->>'currency' then
      raise exception 'Os resumos usam moedas diferentes (% e %). Acerte antes de juntar', ks->>'currency', ds->>'currency';
    end if;
    v_all := coalesce(ks->'products', '[]') || v_add;
    ks := coalesce(ks, ds) || jsonb_build_object(
      'products', v_all,
      'currency', coalesce(nullif(ks->>'currency', ''), nullif(ds->>'currency', '')),
      'categories', (select coalesce(jsonb_agg(distinct c), '[]') from (
                       select p->>'category' c from jsonb_array_elements(v_all) p) z where coalesce(c, '') <> ''),
      'source_files', (select coalesce(jsonb_agg(distinct f), '[]') from (
                       select jsonb_array_elements_text(coalesce(ks->'source_files', '[]')) f
                       union select jsonb_array_elements_text(coalesce(ds->'source_files', '[]'))) z),
      'missing_info', (select coalesce(jsonb_agg(distinct f), '[]') from (
                       select jsonb_array_elements_text(coalesce(nullif(ks->'missing_info', 'null'), '[]')) f
                       union select jsonb_array_elements_text(coalesce(nullif(ds->'missing_info', 'null'), '[]'))) z),
      'notes', nullif(concat_ws(E'\n\n', nullif(ks->>'notes', ''), case when ks is not null then
                 'Juntado de ' || d.reference || ': ' || coalesce(ds->>'notes', '') else ds->>'notes' end), ''),
      'totals', jsonb_build_object(
        'products', jsonb_array_length(v_all),
        'variants', (select coalesce(sum(jsonb_array_length(case when jsonb_typeof(p->'variants') = 'array' then p->'variants' else '[]' end)), 0)
                     from jsonb_array_elements(v_all) p),
        'with_price', (select count(*) from jsonb_array_elements(v_all) p where nullif(p->>'price_min', '') is not null)));
    insert into public.catalogue_summaries (supplier_id, reference, summary, source_files, generated_by, updated_at)
    values (p_keep, k.reference, ks, array(select jsonb_array_elements_text(ks->'source_files')), ks->>'generated_by', now())
    on conflict (supplier_id) do update
      set summary = excluded.summary, source_files = excluded.source_files, updated_at = now();
  end if;

  -- c) Produtos no ar: os escolhidos seguem no ar, agora pelo principal; os outros saem da vitrine
  update public.products
     set supplier_id = p_keep, reference = k.reference, published = published and name = any (v_names)
   where supplier_id = p_dup;
  select count(*) into v_live from public.products where supplier_id = p_keep and published;

  -- d) Pedidos, cotações (as conversas acompanham o pedido) e números da vitrine
  update public.rfqs             set supplier_id = p_keep where supplier_id = p_dup;
  get diagnostics n_rfqs = row_count;
  update public.rfq_quotes       set supplier_id = p_keep where supplier_id = p_dup;
  update public.marketplace_events set supplier_id = p_keep where supplier_id = p_dup;

  -- e) Fila da IA: pedido pendente do repetido passa para o principal
  insert into public.catalogue_jobs (supplier_id, reference, status, requested_at, requested_by, use_site)
  select p_keep, k.reference, 'queued', requested_at, requested_by, use_site
    from public.catalogue_jobs where supplier_id = p_dup and status = 'queued'
  on conflict (supplier_id) do update
    set status = 'queued', requested_at = excluded.requested_at, requested_by = excluded.requested_by,
        use_site = excluded.use_site, started_at = null, finished_at = null, error = null;
  delete from public.catalogue_jobs where supplier_id = p_dup;

  -- f) Arquiva o repetido (e o que já tinha sido juntado nele passa a apontar para o principal)
  update public.suppliers set merged_into = p_keep where merged_into = p_dup;
  update public.suppliers set merged_into = p_keep, merged_at = now(), status = 'rejected' where id = p_dup;

  -- g) Principal: só preenche o que está vazio e soma catálogos, categorias e certificações
  update public.suppliers set
    company_name       = case when company_name = '—' then d.company_name else company_name end,
    business_type      = coalesce(nullif(business_type, ''), d.business_type),
    website            = coalesce(nullif(website, ''), d.website),
    city               = coalesce(nullif(city, ''), d.city),
    state              = coalesce(nullif(state, ''), d.state),
    iec                = coalesce(iec, d.iec),
    gstin              = coalesce(nullif(gstin, ''), d.gstin),
    year_established   = coalesce(year_established, d.year_established),
    contact_salutation = coalesce(nullif(contact_salutation, ''), d.contact_salutation),
    contact_name       = coalesce(nullif(contact_name, ''), d.contact_name),
    designation        = coalesce(nullif(designation, ''), d.designation),
    mobile             = coalesce(mobile, d.mobile),
    main_products      = coalesce(nullif(main_products, ''), d.main_products),
    export_turnover    = coalesce(nullif(export_turnover, ''), d.export_turnover),
    latam_experience   = coalesce(nullif(latam_experience, ''), d.latam_experience),
    categories         = array(select distinct e from unnest(coalesce(categories, '{}') || coalesce(d.categories, '{}')) e),
    certifications     = array(select distinct e from unnest(coalesce(certifications, '{}') || coalesce(d.certifications, '{}')) e),
    catalogue_files    = coalesce(catalogue_files, '{}')
                         || array(select e from unnest(coalesce(d.catalogue_files, '{}')) e where e <> all (coalesce(k.catalogue_files, '{}'))),
    catalogue_link     = coalesce(nullif(catalogue_link, ''), d.catalogue_link),
    verified           = verified or d.verified,
    status             = case when v_live > 0 then 'published' else status end,
    internal_notes     = concat_ws(E'\n', nullif(internal_notes, ''),
                           to_char(now(), 'DD/MM/YYYY') || ': juntado com ' || d.reference || ' (' || d.email || ')'
                           || case when nullif(d.catalogue_link, '') is not null and nullif(k.catalogue_link, '') is not null
                                    and d.catalogue_link <> k.catalogue_link then '. Outro link de catálogo: ' || d.catalogue_link else '' end,
                           nullif(d.internal_notes, ''))
  where id = p_keep;

  v_result := jsonb_build_object('reference', k.reference, 'dup_reference', d.reference,
    'products_added', n_add, 'products_live', v_live, 'rfqs', n_rfqs, 'quotes', cardinality(v_quotes));
  insert into public.supplier_merges (keep_id, dup_id, before, result) values (p_keep, p_dup, v_before, v_result);
  return v_result;
end $$;
revoke all on function public.merge_suppliers(uuid, uuid, integer[]) from public, anon;
grant execute on function public.merge_suppliers(uuid, uuid, integer[]) to authenticated;

-- 4) Cadastro pelo site e pelo WhatsApp -------------------------------------------
-- Igual ao de email-suppliers.sql, com um passo novo no começo: mesmo IEC + mesmo e-mail.
create or replace function public.register_supplier(p jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p->>'email'));
  v_ref   text := nullif(btrim(p->>'reference'), '');
  v_stub  public.suppliers%rowtype;
  v_cats  text[] := array(select jsonb_array_elements_text(coalesce(p->'categories',     '[]'::jsonb)));
  v_certs text[] := array(select jsonb_array_elements_text(coalesce(p->'certifications', '[]'::jsonb)));
  v_files text[] := array(select jsonb_array_elements_text(coalesce(p->'catalogue_files','[]'::jsonb)));
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_try   int  := 0;
  v_iec   text := upper(nullif(btrim(p->>'iec'), ''));
  v_main  public.suppliers%rowtype;
  v_new   text[];
begin
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'consent required';
  end if;
  if v_email is null or position('@' in v_email) = 0 then
    raise exception 'email required';
  end if;

  -- 0) mesma empresa (mesmo IEC E mesmo e-mail) já cadastrada e verificada? entra na mais antiga.
  --    Se aquele cadastro já foi juntado a outro, entra no principal. Só preenche campos
  --    vazios: este cadastro é público e não pode trocar dados que já existem.
  if v_iec is not null then
    perform pg_advisory_xact_lock(hashtext('supplier:' || v_iec));   -- dois envios ao mesmo tempo
    select m.* into v_main
      from public.suppliers s join public.suppliers m on m.id = coalesce(s.merged_into, s.id)
     where s.iec = v_iec and lower(s.email) = v_email
       and m.verified and m.status <> 'rejected'
     order by m.created_at asc limit 1;
    if found then
      v_new := array(select distinct e from unnest(v_files) e where e <> all (coalesce(v_main.catalogue_files, '{}')));
      update public.suppliers set
        business_type      = coalesce(nullif(business_type, ''), p->>'business_type'),
        website            = coalesce(nullif(website, ''), p->>'website'),
        city               = coalesce(nullif(city, ''), p->>'city'),
        state              = coalesce(nullif(state, ''), p->>'state'),
        gstin              = coalesce(nullif(gstin, ''), nullif(btrim(p->>'gstin'), '')),
        year_established   = coalesce(year_established, nullif(p->>'year_established', '')::int),
        designation        = coalesce(nullif(designation, ''), p->>'designation'),
        mobile             = coalesce(mobile, nullif(btrim(p->>'mobile'), '')),
        main_products      = coalesce(nullif(main_products, ''), p->>'main_products'),
        export_turnover    = coalesce(nullif(export_turnover, ''), p->>'export_turnover'),
        latam_experience   = coalesce(nullif(latam_experience, ''), p->>'latam_experience'),
        categories         = case when coalesce(cardinality(categories), 0) = 0 then v_cats else categories end,
        certifications     = case when coalesce(cardinality(certifications), 0) = 0 then v_certs else certifications end,
        catalogue_files    = coalesce(catalogue_files, '{}') || v_new,
        catalogue_link     = coalesce(nullif(catalogue_link, ''), nullif(btrim(p->>'catalogue_link'), '')),
        resubmitted_at     = now(),
        internal_notes     = concat_ws(E'\n', nullif(internal_notes, ''),
          to_char(now(), 'DD/MM/YYYY') || ': o fornecedor se cadastrou de novo (mesmo IEC e e-mail); '
          || cardinality(v_new) || ' arquivo(s) novo(s)'
          || case when nullif(btrim(p->>'catalogue_link'), '') is not null and btrim(p->>'catalogue_link') is distinct from catalogue_link
                  then '; link enviado: ' || left(btrim(p->>'catalogue_link'), 500) else '' end)
       where id = v_main.id;
      return v_main.reference;
    end if;
  end if;

  -- 1) existe stub NÃO verificado com o mesmo e-mail? então junta nele.
  select * into v_stub from public.suppliers
   where lower(email) = v_email and verified = false and merged_into is null
   order by created_at asc limit 1;

  if found then
    update public.suppliers set
      company_name       = coalesce(nullif(btrim(p->>'company_name'), ''), company_name),
      business_type      = p->>'business_type',
      website            = p->>'website',
      city               = p->>'city',
      state              = p->>'state',
      iec                = v_iec,
      gstin              = nullif(btrim(p->>'gstin'), ''),
      year_established   = nullif(p->>'year_established', '')::int,
      contact_salutation = p->>'contact_salutation',
      contact_name       = p->>'contact_name',
      designation        = p->>'designation',
      mobile             = nullif(btrim(p->>'mobile'), ''),
      whatsapp           = coalesce((p->>'whatsapp')::boolean, true),
      categories         = v_cats,
      main_products      = p->>'main_products',
      certifications     = v_certs,
      export_turnover    = p->>'export_turnover',
      latam_experience   = p->>'latam_experience',
      catalogue_link     = coalesce(nullif(btrim(p->>'catalogue_link'), ''), catalogue_link),
      catalogue_files    = (select array(select distinct e
                                         from unnest(coalesce(catalogue_files, '{}') || v_files) e)),
      consent            = true,
      consent_text       = p->>'consent_text',
      utm_source         = p->>'utm_source',
      utm_medium         = p->>'utm_medium',
      utm_campaign       = p->>'utm_campaign',
      user_agent         = p->>'user_agent',
      verified           = true
     where id = v_stub.id;
    return v_stub.reference;
  end if;

  -- 2) senão, cria um cadastro novo, verificado.
  if v_ref is null or exists (select 1 from public.suppliers where reference = v_ref) then
    loop
      v_ref := 'IB-';
      for i in 1..6 loop
        v_ref := v_ref || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
      end loop;
      exit when not exists (select 1 from public.suppliers where reference = v_ref);
      v_try := v_try + 1;
      if v_try > 50 then raise exception 'could not allocate reference'; end if;
    end loop;
  end if;

  insert into public.suppliers (
    reference, status, source, verified,
    company_name, business_type, website, city, state, iec, gstin, year_established,
    contact_salutation, contact_name, designation, email, mobile, whatsapp,
    categories, main_products, certifications, export_turnover, latam_experience,
    catalogue_files, catalogue_link, consent, consent_text,
    utm_source, utm_medium, utm_campaign, user_agent
  ) values (
    v_ref, 'new', 'register', true,
    p->>'company_name', p->>'business_type', p->>'website', p->>'city', p->>'state',
    v_iec, nullif(btrim(p->>'gstin'), ''), nullif(p->>'year_established', '')::int,
    p->>'contact_salutation', p->>'contact_name', p->>'designation', v_email,
    nullif(btrim(p->>'mobile'), ''), coalesce((p->>'whatsapp')::boolean, true),
    v_cats, p->>'main_products', v_certs, p->>'export_turnover', p->>'latam_experience',
    v_files, nullif(btrim(p->>'catalogue_link'), ''), true, p->>'consent_text',
    p->>'utm_source', p->>'utm_medium', p->>'utm_campaign', p->>'user_agent'
  );
  return v_ref;
end $$;

revoke all on function public.register_supplier(jsonb) from public;
grant execute on function public.register_supplier(jsonb) to anon, authenticated;
