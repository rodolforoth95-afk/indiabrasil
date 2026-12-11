-- =====================================================================
-- India Brazil – fornecedores cadastrados por e-mail (não verificados)
-- Rode DEPOIS de supabase-setup.sql, marketplace-setup.sql e admin-setup.sql.
-- Supabase > SQL Editor > New query > cole tudo > Run. Pode rodar de novo sem problema.
--
-- O que isto faz:
--  • Marca cada fornecedor como "verificado" (confirmou a própria identidade ao se
--    cadastrar) ou não. Quem já está no banco veio do cadastro => verificado.
--  • Deixa o time criar no /admin um fornecedor só com e-mail + catálogo: vira um
--    cadastro real, com IB-XXXX próprio, NÃO verificado, pronto para processar/publicar.
--  • Quando o fornecedor se cadastrar sozinho com o MESMO e-mail, o cadastro dele
--    se junta a esse (mantendo o IB-XXXX e os produtos já publicados) e vira verificado.
--  • A vitrine (marketplace_suppliers.verified) passa a refletir essa verificação real:
--    fornecedor por e-mail, mesmo publicado, aparece SEM selo "Verificado".
-- =====================================================================

-- 1) Colunas novas em suppliers --------------------------------------------------
-- verified: nasce TRUE para quem já existe (todos se autocadastraram). Depois o padrão
-- vira FALSE, para os stubs criados pela equipe nascerem não verificados.
alter table public.suppliers add column if not exists verified boolean not null default true;
alter table public.suppliers alter column verified set default false;

-- source: como o cadastro nasceu ('register' = fornecedor se cadastrou; 'email' = equipe criou)
alter table public.suppliers add column if not exists source text not null default 'register';
do $$ begin
  alter table public.suppliers add constraint suppliers_source_chk check (source in ('register','email'));
exception when duplicate_object then null; end $$;

-- Stub de e-mail ainda não tem esses dados: deixe-os opcionais (os CHECK de formato
-- já aceitam NULL; só passam a valer quando o fornecedor se cadastrar de verdade).
alter table public.suppliers alter column iec          drop not null;
alter table public.suppliers alter column contact_name drop not null;
alter table public.suppliers alter column mobile       drop not null;

create index if not exists suppliers_verified_idx on public.suppliers (verified);

-- 2) Vitrine: o selo "Verificado" passa a vir da verificação real -----------------
create or replace view public.marketplace_suppliers as
select s.id, s.reference, s.state, s.business_type, s.year_established,
       s.certifications, s.categories, s.export_turnover,
       s.verified as verified
from public.suppliers s
where exists (select 1 from public.products p where p.supplier_id = s.id and p.published);

grant select on public.marketplace_suppliers to anon, authenticated;

-- 3) /admin: criar um fornecedor só com e-mail + catálogo -------------------------
-- Gera um IB-XXXX único, grava um cadastro NÃO verificado (source='email'). A equipe
-- sobe o catálogo depois e usa "Processar com IA" / "Publicar" como em qualquer outro.
create or replace function public.create_email_supplier(
  p_email text, p_company text default null, p_link text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ref   text;
  v_id    uuid;
  v_alpha text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_try   int  := 0;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if p_email is null or position('@' in p_email) = 0 then
    raise exception 'email required';
  end if;

  loop
    v_ref := 'IB-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_alpha, 1 + floor(random() * length(v_alpha))::int, 1);
    end loop;
    exit when not exists (select 1 from public.suppliers where reference = v_ref);
    v_try := v_try + 1;
    if v_try > 50 then raise exception 'could not allocate reference'; end if;
  end loop;

  insert into public.suppliers
    (reference, status, source, verified, company_name, email, catalogue_link, consent, consent_text)
  values
    (v_ref, 'new', 'email', false,
     coalesce(nullif(btrim(p_company), ''), '—'),
     lower(btrim(p_email)),
     nullif(btrim(p_link), ''),
     true, 'Catálogo enviado por e-mail (cadastrado pela equipe India Brasil).')
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'reference', v_ref);
end $$;

revoke all on function public.create_email_supplier(text, text, text) from public, anon;
grant execute on function public.create_email_supplier(text, text, text) to authenticated;

-- 4) Cadastro do fornecedor (usado pelo register.html) ----------------------------
-- Se já existe um stub NÃO verificado com o mesmo e-mail, preenche-o e marca como
-- verificado (mantendo o MESMO IB-XXXX e os produtos já publicados). Senão, cria um
-- cadastro novo verificado. Devolve a referência (IB-XXXX) para a tela de conclusão.
-- Observação de segurança: é aberta ao público, como o INSERT anônimo de hoje. Ela só
-- "reivindica" stubs não verificados e sempre exige consent=true; não lê status nem
-- internal_notes do payload. É a mesma exposição do cadastro anônimo atual.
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
begin
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'consent required';
  end if;
  if v_email is null or position('@' in v_email) = 0 then
    raise exception 'email required';
  end if;

  -- 1) existe stub NÃO verificado com o mesmo e-mail? então junta nele.
  select * into v_stub from public.suppliers
   where lower(email) = v_email and verified = false
   order by created_at asc limit 1;

  if found then
    update public.suppliers set
      company_name       = coalesce(nullif(btrim(p->>'company_name'), ''), company_name),
      business_type      = p->>'business_type',
      website            = p->>'website',
      city               = p->>'city',
      state              = p->>'state',
      iec                = nullif(btrim(p->>'iec'), ''),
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
    nullif(btrim(p->>'iec'), ''), nullif(btrim(p->>'gstin'), ''), nullif(p->>'year_established', '')::int,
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

-- 5) Storage: a equipe pode subir catálogos pelo /admin ---------------------------
drop policy if exists "admins upload catalogues" on storage.objects;
create policy "admins upload catalogues"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'catalogues' and public.is_admin());

-- 6) O bucket catalogues passa a aceitar e-mail (.eml) ----------------------------
-- Assim o time pode anexar o próprio e-mail enviado; tools/catalogues.py lê o corpo
-- do e-mail e extrai os anexos (PDF/planilha/imagem) para processar como sempre.
update storage.buckets
   set allowed_mime_types = array[
     'application/pdf',
     'application/vnd.ms-excel',
     'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
     'application/vnd.ms-powerpoint',
     'application/vnd.openxmlformats-officedocument.presentationml.presentation',
     'image/jpeg', 'image/png',
     'message/rfc822'
   ]
 where id = 'catalogues';
