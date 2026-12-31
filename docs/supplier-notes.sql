-- =====================================================================
-- India Brazil – notas internas só para a equipe
-- Rode DEPOIS de merge-suppliers.sql. Não depende de deploy do site.
-- Supabase > SQL Editor > New query > cole tudo > Run. Pode rodar de novo sem problema.
--
-- O fornecedor lê a própria linha de `suppliers` no portal, com todas as colunas. Por isso
-- as notas da equipe passam para `supplier_notes`, que só administradores leem. Tudo que for
-- gravado em suppliers.internal_notes (junção, recadastro, edição no painel) vai sozinho
-- para lá, e a coluna fica sempre vazia.
-- =====================================================================

-- 1) Tabela só da equipe
create table if not exists public.supplier_notes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  created_by  uuid default auth.uid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  body        text not null
);
create index if not exists supplier_notes_supplier_idx on public.supplier_notes (supplier_id, created_at desc);
alter table public.supplier_notes enable row level security;
revoke all on public.supplier_notes from anon, authenticated;
grant select, insert, update, delete on public.supplier_notes to authenticated;
drop policy if exists "admins manage notes" on public.supplier_notes;
create policy "admins manage notes"
  on public.supplier_notes for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 2) O que for gravado na coluna antiga vai para a tabela
create or replace function public.supplier_notes_move()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if nullif(btrim(new.internal_notes), '') is not null then
    insert into public.supplier_notes (supplier_id, body) values (new.id, new.internal_notes);
  end if;
  new.internal_notes := null;
  return new;
end $$;
revoke all on function public.supplier_notes_move() from public, anon, authenticated;
drop trigger if exists supplier_notes_move on public.suppliers;
create trigger supplier_notes_move before update on public.suppliers
  for each row when (new.internal_notes is not null) execute function public.supplier_notes_move();

-- 3) Move as notas que já existem e garante que a coluna fique vazia
update public.suppliers set internal_notes = internal_notes where internal_notes is not null;
alter table public.suppliers drop constraint if exists internal_notes_go_to_supplier_notes;
alter table public.suppliers add constraint internal_notes_go_to_supplier_notes check (internal_notes is null);

-- 4) Portal: o fornecedor também baixa os catálogos que vieram de um cadastro juntado ao dele
create or replace function public.my_supplier_refs()
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select s.reference from public.suppliers s
  where s.id in (select public.my_supplier_ids()) or s.merged_into in (select public.my_supplier_ids())
$$;
revoke all on function public.my_supplier_refs() from public, anon;
grant execute on function public.my_supplier_refs() to authenticated;

drop policy if exists "supplier reads own catalogues" on storage.objects;
create policy "supplier reads own catalogues"
  on storage.objects for select to authenticated
  using (bucket_id = 'catalogues' and public.has_2fa()
         and (storage.foldername(name))[1] in (select public.my_supplier_refs()));
